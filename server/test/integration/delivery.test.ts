import crypto from "node:crypto";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scheduler } from "../../src/scheduler/scheduler.js";
import { makeServer, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";
const C = "+919876500003";
const RING_MS = 2_000; // shortened ring timeout for tests (45 s in production)

let s: TestServer;
let sched: Scheduler;
let a: string;
let b: string;
let c: string;
let bId: string;

beforeEach(async () => {
  s = makeServer({ timing: { ringTimeoutMs: RING_MS } });
  sched = new Scheduler(s.ctx);
  a = await signUp(s, A, "Asha");
  b = await signUp(s, B, "Bilal");
  c = await signUp(s, C, "Chitra");
  bId = (await request(s.app).get("/api/me").set("Cookie", b)).body.user.id;
  await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }] });
});
afterEach(() => {
  sched.stop();
  s.close();
});

function webm(): Buffer {
  const buf = crypto.randomBytes(2000);
  buf.writeUInt32BE(0x1a45dfa3, 0);
  return buf;
}

async function create(inMs = 60_000, title = "Take your medicine"): Promise<string> {
  const res = await request(s.app)
    .post("/api/reminders")
    .set("Cookie", a)
    .field("recipientId", bId)
    .field("title", title)
    .field("scheduledAt", String(s.clock.t + inMs))
    .field("mimeType", "audio/webm")
    .field("durationMs", "3000")
    .field("clientRequestId", crypto.randomUUID())
    .attach("audio", webm(), { filename: "r.webm", contentType: "audio/webm" });
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  return res.body.reminder.id;
}

const get = async (cookie: string, id: string) => (await request(s.app).get(`/api/reminders/${id}`).set("Cookie", cookie)).body.reminder;
const act = (cookie: string, attemptId: string, action: string) => request(s.app).post(`/api/attempts/${attemptId}/${action}`).set("Cookie", cookie);
const incoming = async (cookie: string) => (await request(s.app).get("/api/incoming").set("Cookie", cookie)).body;

/** Create, let it fall due, and return the reminder and its attempt 1. */
async function due(inMs = 60_000) {
  const id = await create(inMs);
  s.clock.advance(inMs);
  sched.tick();
  const r = await get(a, id);
  return { id, attemptId: r.attempts[0].id as string };
}

describe("scheduler", () => {
  it("does nothing before the time, then notifies attempt 1 when due (no push yet)", async () => {
    const id = await create(60_000);
    s.clock.advance(59_000);
    expect(sched.tick().delivered).toBe(0);
    expect((await get(a, id)).attempts[0].notifiedAt).toBeNull();
    s.clock.advance(1_000);
    expect(sched.tick().delivered).toBe(1);
    const r = await get(a, id);
    expect(r.status).toBe("Scheduled"); // a notification is NOT Delivered
    expect(r.attempts).toHaveLength(1);
    expect(r.attempts[0]).toMatchObject({ notifiedAt: s.clock.t, pushStatus: "none", shownAt: null });
    expect(sched.tick().delivered).toBe(0); // only once
  });

  it("still fires scheduled reminders after a server restart", async () => {
    const id = await create(60_000);
    s.close();
    s = makeServer({ dataDir: s.dataDir, timing: { ringTimeoutMs: RING_MS } });
    sched = new Scheduler(s.ctx);
    s.clock.advance(5 * 60_000); // came back late: overdue reminders go out on the first tick
    expect(sched.tick().delivered).toBe(1);
    const r = await get(a, id);
    expect(r.attempts[0].notifiedAt).not.toBeNull();
  });
});

describe("the happy path", () => {
  it("shown -> Delivered, accept, playback-complete -> Played, heeded -> Heeded; status synced for both users", async () => {
    const { id, attemptId } = await due();
    expect((await incoming(b)).current.attempt.id).toBe(attemptId);

    const shown = await act(b, attemptId, "shown");
    expect(shown.status).toBe(200);
    expect(shown.body.reminder.status).toBe("Delivered");
    expect(typeof shown.body.serverNow).toBe("number");

    // Idempotent: a second shown changes nothing (shownAt keeps its first value).
    const firstShownAt = shown.body.reminder.attempts[0].shownAt;
    s.clock.advance(500);
    const again = await act(b, attemptId, "shown");
    expect(again.body.changed).toBe(false);
    expect(again.body.reminder.attempts[0].shownAt).toBe(firstShownAt);

    // Heeded is refused before a full listen.
    const early = await act(b, attemptId, "heeded");
    expect(early.status).toBe(409);
    expect(early.body.error).toBe("not_listened");

    expect((await act(b, attemptId, "accept")).body.reminder.status).toBe("Delivered");
    expect((await act(b, attemptId, "playback-complete")).body.reminder.status).toBe("Played");
    const heeded = await act(b, attemptId, "heeded");
    expect(heeded.body.reminder.status).toBe("Heeded");
    expect(heeded.body.reminder.heededAt).toBe(s.clock.t);

    const seenByA = await get(a, id);
    expect(seenByA.status).toBe("Heeded");
    expect(seenByA.attempts[0]).toMatchObject({ outcome: "Heeded" });
    expect(seenByA.attempts[0].closedAt).not.toBeNull();

    // Final: nothing changes it any more.
    expect((await act(b, attemptId, "dismiss")).body.error).toBe("final");
    expect((await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a)).body.error).toBe("final");
  });
});

describe("45-second ring timeout (shortened)", () => {
  it("marks Missed from the server's shownAt when nobody accepts", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    s.clock.advance(RING_MS - 1);
    expect(sched.tick().missed).toBe(0);
    s.clock.advance(1);
    expect(sched.tick().missed).toBe(1);
    const r = await get(a, id);
    expect(r.status).toBe("Missed");
    expect(r.attempts[0]).toMatchObject({ outcome: "Missed", answeredAt: null });
    expect((await act(b, attemptId, "accept")).status).toBe(409);
  });

  it("does not time out once accepted", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    s.clock.advance(RING_MS * 5);
    sched.tick();
    expect((await get(a, id)).status).toBe("Delivered");
  });

  it("does not start counting until the screen is shown", async () => {
    const { id } = await due();
    s.clock.advance(RING_MS * 10);
    sched.tick();
    expect((await get(a, id)).status).toBe("Scheduled");
  });
});

describe("retry (Ring again)", () => {
  it("creates attempt 2 on the same reminder, keeps attempt 1's outcome, never duplicates reminder or audio", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    s.clock.advance(RING_MS);
    sched.tick(); // Missed

    const retry = await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a);
    expect(retry.status).toBe(201);
    const r = retry.body.reminder;
    expect(r.id).toBe(id);
    expect(r.status).toBe("Missed"); // stays Missed until attempt 2 is shown
    expect(r.attempts.map((x: { attemptNo: number; outcome: string | null }) => [x.attemptNo, x.outcome])).toEqual([
      [1, "Missed"],
      [2, null],
    ]);
    expect(r.attempts[1].initiatedBy).toBe("sender");
    expect((s.ctx.db.prepare("SELECT COUNT(*) n FROM reminders").get() as { n: number }).n).toBe(1);
    expect(fs.readdirSync(s.ctx.dirs.audio)).toHaveLength(1);

    // attempt 1 is stale now
    expect((await act(b, attemptId, "shown")).body.error).toBe("stale_attempt");

    const shown2 = await act(b, retry.body.attemptId, "shown");
    expect(shown2.body.reminder.status).toBe("Delivered");
    await act(b, retry.body.attemptId, "accept");
    expect((await act(b, retry.body.attemptId, "playback-complete")).body.reminder.status).toBe("Played");
  });

  it("is refused while an attempt is open, and before delivery", async () => {
    const id = await create(60_000);
    expect((await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a)).status).toBe(409);
    s.clock.advance(60_000);
    sched.tick();
    const attemptId = (await get(a, id)).attempts[0].id;
    await act(b, attemptId, "shown");
    const busy = await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a);
    expect(busy.status).toBe(409);
    expect(busy.body.error).toBe("attempt_active");
  });

  it("after a retry from Played, Heeded needs a full listen of the new attempt", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    await act(b, attemptId, "playback-complete");
    await act(b, attemptId, "interrupt"); // left after listening: stays Played, attempt closed
    expect((await get(a, id)).status).toBe("Played");

    const retry = await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a);
    const no2 = retry.body.attemptId;
    expect((await act(b, no2, "heeded")).body.error).toBe("not_listened");
    await act(b, no2, "shown");
    await act(b, no2, "accept");
    expect((await act(b, no2, "heeded")).body.error).toBe("not_listened");
    await act(b, no2, "playback-complete");
    expect((await act(b, no2, "heeded")).body.reminder.status).toBe("Heeded");
  });
});

describe("authorisation", () => {
  it("user C gets 404 for every attempt action, retry, listen and incoming data", async () => {
    const { id, attemptId } = await due();
    for (const action of ["shown", "accept", "dismiss", "playback-complete", "interrupt", "heeded"]) {
      expect((await act(c, attemptId, action)).status).toBe(404);
    }
    expect((await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", c)).status).toBe(404);
    expect((await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", c)).status).toBe(404);
    expect((await incoming(c)).current).toBeNull();
    expect((await get(a, id)).status).toBe("Scheduled"); // nothing C did had any effect
  });

  it("the sender cannot act as the recipient, and the recipient cannot Ring again", async () => {
    const { id, attemptId } = await due();
    expect((await act(a, attemptId, "shown")).status).toBe(404);
    expect((await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", b)).status).toBe(404);
  });

  it("the recipient cannot act on an attempt before the reminder is due", async () => {
    const id = await create(60_000);
    const attemptId = (await get(a, id)).attempts[0].id;
    expect((await act(b, attemptId, "shown")).status).toBe(404);
  });
});

describe("other outcomes", () => {
  it("Not now before playback -> Ignored (final)", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    expect((await act(b, attemptId, "dismiss")).body.reminder.status).toBe("Ignored");
    expect((await request(s.app).post(`/api/reminders/${id}/retry`).set("Cookie", a)).body.error).toBe("final");
  });

  it("leaving playback early -> Interrupted; recipient Listen starts a no-ring, no-timeout attempt", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    expect((await act(b, attemptId, "interrupt")).body.reminder.status).toBe("Interrupted");

    const listen = await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", b);
    expect(listen.status).toBe(201);
    const att = listen.body.reminder.attempts[1];
    expect(listen.body.reminder.status).toBe("Delivered");
    expect(att).toMatchObject({ attemptNo: 2, initiatedBy: "recipient" });
    expect(att.shownAt).not.toBeNull();
    expect(att.answeredAt).not.toBeNull();
    s.clock.advance(RING_MS * 10);
    sched.tick();
    expect((await get(a, id)).status).toBe("Delivered"); // no timeout
    await act(b, listen.body.attemptId, "playback-complete");
    expect((await act(b, listen.body.attemptId, "heeded")).body.reminder.status).toBe("Heeded");
  });

  it("an abandoned playback session is closed as Interrupted by the server", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    s.clock.advance(s.ctx.timing.abandonedSessionMs + 6_000);
    expect(sched.tick().interrupted).toBe(1);
    expect((await get(a, id)).status).toBe("Interrupted");
  });
});

describe("one incoming session at a time, queued by scheduledAt then createdAt", () => {
  it("shows the earliest first and refuses to open a second session", async () => {
    const later = await create(90_000);
    const first = await create(60_000);
    const sameTimeLaterCreated = await create(60_000);
    s.clock.advance(90_000);
    sched.tick();

    const q = await incoming(b);
    expect(q.current.reminder.id).toBe(first);
    expect(q.queued).toBe(2);

    const att = (id: string) => get(a, id).then((r) => r.attempts[0].id as string);
    await act(b, await att(first), "shown");
    const second = await act(b, await att(later), "shown");
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("busy");

    await act(b, await att(first), "dismiss");
    expect((await incoming(b)).current.reminder.id).toBe(sameTimeLaterCreated);
  });
});

describe("SSE", () => {
  it("sends hello with current state on connect, and reminder events to sender and recipient only", async () => {
    const server = s.app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const open = (cookie: string) => {
      const ctrl = new AbortController();
      const done = fetch(`http://127.0.0.1:${port}/api/events`, { headers: { Cookie: cookie }, signal: ctrl.signal }).then(async (res) => {
        expect(res.headers.get("content-type")).toContain("text/event-stream");
        return res.body!.getReader();
      });
      return { ctrl, done };
    };
    const readUntil = async (reader: ReadableStreamDefaultReader<Uint8Array>, text: string, buf = { s: "" }) => {
      const dec = new TextDecoder();
      while (!buf.s.includes(text)) {
        const { value, done } = await reader.read();
        if (done) break;
        buf.s += dec.decode(value);
      }
      return buf.s;
    };
    try {
      expect((await fetch(`http://127.0.0.1:${port}/api/events`)).status).toBe(401);
      const sa = open(a);
      const sb = open(b);
      const sc = open(c);
      const [ra, rb, rc] = await Promise.all([sa.done, sb.done, sc.done]);
      const ba = { s: "" };
      const bb = { s: "" };
      const bc = { s: "" };
      await Promise.all([readUntil(ra, "event: hello", ba), readUntil(rb, "event: hello", bb), readUntil(rc, "event: hello", bc)]);

      const id = await create(10_000);
      s.clock.advance(10_000);
      sched.tick();
      await readUntil(rb, "event: reminder.due", bb);
      await readUntil(ra, id, ba);
      expect(bb.s).toContain(id);
      expect(ba.s).toContain("event: reminder.updated");

      // Give C's stream a moment, then check it never heard about the reminder.
      await new Promise((r) => setTimeout(r, 50));
      expect(bc.s).not.toContain(id);
      expect(s.ctx.hub.connections()).toBe(3);
      for (const x of [sa, sb, sc]) x.ctrl.abort();
    } finally {
      s.ctx.hub.closeAll();
      server.close();
    }
  });
});
