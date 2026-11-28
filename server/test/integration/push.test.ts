import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pushesSettled } from "../../src/push/notify.js";
import type { PushOutcome, PushTarget, PushTransport } from "../../src/push/transport.js";
import { Scheduler } from "../../src/scheduler/scheduler.js";
import { makeServer, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";

/** A scripted push service: replies per endpoint, records every request. */
class FakePush implements PushTransport {
  sent: { endpoint: string; payload: Record<string, string> }[] = [];
  replies = new Map<string, PushOutcome>();
  async send(target: PushTarget, payload: string): Promise<PushOutcome> {
    this.sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
    return this.replies.get(target.endpoint) ?? { ok: true, statusCode: 201 };
  }
}

const KEYS = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };
const endpoint = (n: string) => `https://push.example.test/send/${n}`;

let s: TestServer;
let push: FakePush;
let sched: Scheduler;
let a: string;
let b: string;
let bId: string;

beforeEach(async () => {
  push = new FakePush();
  s = makeServer({ push });
  sched = new Scheduler(s.ctx);
  a = await signUp(s, A, "Asha");
  b = await signUp(s, B, "Bilal");
  bId = (await request(s.app).get("/api/me").set("Cookie", b)).body.user.id;
  await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }] });
});
afterEach(() => s.close());

const subscribe = (cookie: string, ep: string) => request(s.app).post("/api/push/subscribe").set("Cookie", cookie).send({ endpoint: ep, keys: KEYS });

async function dueReminder() {
  const audio = crypto.randomBytes(800);
  audio.writeUInt32BE(0x1a45dfa3, 0);
  const res = await request(s.app)
    .post("/api/reminders")
    .set("Cookie", a)
    .field("recipientId", bId)
    .field("title", "Take your medicine")
    .field("scheduledAt", String(s.clock.t + 60_000))
    .field("mimeType", "audio/webm")
    .field("durationMs", "3000")
    .field("clientRequestId", crypto.randomUUID())
    .attach("audio", audio, { filename: "r.webm", contentType: "audio/webm" });
  s.clock.advance(60_000);
  sched.tick();
  await pushesSettled(s.ctx);
  const id = res.body.reminder.id as string;
  const r = (await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).body.reminder;
  return { id, r, attempt: r.attempts[r.attempts.length - 1] };
}

describe("subscription API", () => {
  it("returns the public VAPID key from DATA_DIR/vapid.json", async () => {
    const res = await request(s.app).get("/api/push/vapid-key").set("Cookie", b);
    const onDisk = JSON.parse(fs.readFileSync(path.join(s.dataDir, "vapid.json"), "utf8"));
    expect(res.body.publicKey).toBe(onDisk.publicKey);
    expect(JSON.stringify(res.body)).not.toContain(onDisk.privateKey);
  });

  it("stores subscriptions per user, unique per endpoint, and moves a browser to whoever signs in", async () => {
    expect((await subscribe(b, endpoint("phone"))).body.devices).toBe(1);
    expect((await subscribe(b, endpoint("phone"))).body.devices).toBe(1); // idempotent
    expect((await subscribe(b, endpoint("laptop"))).body.devices).toBe(2);
    // The same browser later used by A: the endpoint now belongs to A only.
    expect((await subscribe(a, endpoint("laptop"))).body.devices).toBe(1);
    const rows = s.ctx.db.prepare("SELECT userId, endpoint FROM push_subscriptions ORDER BY endpoint").all() as { userId: string; endpoint: string }[];
    expect(rows).toHaveLength(2);
    expect((await request(s.app).get("/api/push/status").set("Cookie", b)).body).toEqual({ available: true, devices: 1 });
  });

  it("validates input, needs a session, and deletes only your own subscription", async () => {
    expect((await request(s.app).post("/api/push/subscribe").send({ endpoint: endpoint("x"), keys: KEYS })).status).toBe(401);
    expect((await subscribe(b, "http://insecure.example/push")).status).toBe(400);
    expect((await request(s.app).post("/api/push/subscribe").set("Cookie", b).send({ endpoint: endpoint("x"), keys: { p256dh: "!!", auth: "x" } })).status).toBe(400);
    await subscribe(b, endpoint("phone"));
    expect((await request(s.app).delete("/api/push/subscribe").set("Cookie", a).send({ endpoint: endpoint("phone") })).status).toBe(404);
    expect((await request(s.app).delete("/api/push/subscribe").set("Cookie", b).send({ endpoint: endpoint("phone") })).status).toBe(200);
    expect(s.ctx.db.prepare("SELECT COUNT(*) n FROM push_subscriptions").get()).toEqual({ n: 0 });
  });
});

describe("sending when a reminder is due", () => {
  it("pushes to the recipient's devices only and records 'sent' honestly; it is NOT Delivered", async () => {
    await subscribe(b, endpoint("b-phone"));
    await subscribe(b, endpoint("b-laptop"));
    await subscribe(a, endpoint("a-phone")); // the sender's own device must not ring
    const { id, r, attempt } = await dueReminder();
    expect(push.sent.map((x) => x.endpoint).sort()).toEqual([endpoint("b-laptop"), endpoint("b-phone")]);
    expect(push.sent[0].payload).toMatchObject({ type: "reminder.due", reminderId: id, attemptId: attempt.id, title: "Take your medicine", senderName: "Asha", url: `/incoming/${id}/${attempt.id}` });
    expect(r.status).toBe("Scheduled"); // a push is not Delivered
    expect(attempt).toMatchObject({ pushStatus: "sent", shownAt: null });
    expect(attempt.notifiedAt).not.toBeNull();
    expect(attempt.pushDetail).toMatch(/accepted it for 2 of 2 devices.*does not confirm it was shown/);
  });

  it("records 'none' when the recipient has no subscriptions", async () => {
    const { attempt } = await dueReminder();
    expect(push.sent).toHaveLength(0);
    expect(attempt).toMatchObject({ pushStatus: "none" });
    expect(attempt.pushDetail).toMatch(/not turned on notifications/);
  });

  it("a failed push records 'failed' with the reason and never marks the reminder Delivered", async () => {
    await subscribe(b, endpoint("broken"));
    push.replies.set(endpoint("broken"), { ok: false, statusCode: 500, reason: "server error" });
    const { r, attempt } = await dueReminder();
    expect(attempt).toMatchObject({ pushStatus: "failed", shownAt: null });
    expect(attempt.pushDetail).toMatch(/All 1 push request failed \(500\)/);
    expect(r.status).toBe("Scheduled");
    // The incoming screen is still how it gets Delivered.
    const shown = await request(s.app).post(`/api/attempts/${attempt.id}/shown`).set("Cookie", b);
    expect(shown.body.reminder.status).toBe("Delivered");
  });

  it("deletes subscriptions the push service reports as gone (404/410), keeps the rest", async () => {
    await subscribe(b, endpoint("gone-410"));
    await subscribe(b, endpoint("gone-404"));
    await subscribe(b, endpoint("flaky-500"));
    await subscribe(b, endpoint("ok"));
    push.replies.set(endpoint("gone-410"), { ok: false, statusCode: 410, reason: "Gone" });
    push.replies.set(endpoint("gone-404"), { ok: false, statusCode: 404, reason: "Not Found" });
    push.replies.set(endpoint("flaky-500"), { ok: false, statusCode: 500, reason: "oops" });
    const { attempt } = await dueReminder();
    expect(attempt.pushStatus).toBe("sent"); // one device accepted
    expect(attempt.pushDetail).toMatch(/1 of 4/);
    const left = (s.ctx.db.prepare("SELECT endpoint FROM push_subscriptions ORDER BY endpoint").all() as { endpoint: string }[]).map((x) => x.endpoint);
    expect(left).toEqual([endpoint("flaky-500"), endpoint("ok")]);
  });

  it("records 'unsupported' when push is unavailable on the server", async () => {
    s.close();
    s = makeServer({ push: null });
    sched = new Scheduler(s.ctx);
    a = await signUp(s, A, "Asha");
    b = await signUp(s, B, "Bilal");
    bId = (await request(s.app).get("/api/me").set("Cookie", b)).body.user.id;
    await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }] });
    const { attempt, r } = await dueReminder();
    expect(attempt.pushStatus).toBe("unsupported");
    expect(r.status).toBe("Scheduled");
  });

  it("Ring again pushes the new attempt; recipient Listen does not", async () => {
    await subscribe(b, endpoint("b-phone"));
    const { id, attempt } = await dueReminder();
    await request(s.app).post(`/api/attempts/${attempt.id}/shown`).set("Cookie", b);
    await request(s.app).post(`/api/attempts/${attempt.id}/accept`).set("Cookie", b);
    await request(s.app).post(`/api/attempts/${attempt.id}/interrupt`).set("Cookie", b);
    push.sent = [];
    const retry = await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a);
    await pushesSettled(s.ctx);
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0].payload.attemptId).toBe(retry.body.attemptId);
    const r = (await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).body.reminder;
    expect(r.attempts[1]).toMatchObject({ pushStatus: "sent" });
  });

  it("keeps the same VAPID keys and subscriptions across a server restart", async () => {
    await subscribe(b, endpoint("b-phone"));
    const before = fs.readFileSync(path.join(s.dataDir, "vapid.json"), "utf8");
    const key1 = (await request(s.app).get("/api/push/vapid-key").set("Cookie", b)).body.publicKey;
    s.close();
    push = new FakePush();
    s = makeServer({ dataDir: s.dataDir, push });
    sched = new Scheduler(s.ctx);
    expect(fs.readFileSync(path.join(s.dataDir, "vapid.json"), "utf8")).toBe(before);
    expect((await request(s.app).get("/api/push/vapid-key").set("Cookie", b)).body.publicKey).toBe(key1);
    const { attempt } = await dueReminder();
    expect(push.sent.map((x) => x.endpoint)).toEqual([endpoint("b-phone")]);
    expect(attempt.pushStatus).toBe("sent");
  });
});
