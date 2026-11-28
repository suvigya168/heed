import crypto from "node:crypto";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scheduler } from "../../src/scheduler/scheduler.js";
import { makeServer, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";
const C = "+919876500003";

let s: TestServer;
let a: string, b: string, c: string;
let aId: string, bId: string, cId: string;

beforeEach(async () => {
  s = makeServer({ push: null });
  a = await signUp(s, A, "Asha");
  b = await signUp(s, B, "Bilal");
  c = await signUp(s, C, "Chitra");
  const id = async (cookie: string) => (await request(s.app).get("/api/me").set("Cookie", cookie)).body.user.id as string;
  [aId, bId, cId] = [await id(a), await id(b), await id(c)];
  await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }, { name: "Chitra", phone: C }] });
  await request(s.app).post("/api/contacts").set("Cookie", b).send({ contacts: [{ name: "Asha", phone: A }] });
});
afterEach(() => s.close());

async function send(cookie: string, to: string, title: string, inMs = 60_000): Promise<string> {
  const audio = crypto.randomBytes(500);
  audio.writeUInt32BE(0x1a45dfa3, 0);
  const res = await request(s.app)
    .post("/api/reminders")
    .set("Cookie", cookie)
    .field("recipientId", to)
    .field("title", title)
    .field("scheduledAt", String(s.clock.t + inMs))
    .field("mimeType", "audio/webm")
    .field("durationMs", "2000")
    .field("clientRequestId", crypto.randomUUID())
    .attach("audio", audio, { filename: "r.webm", contentType: "audio/webm" });
  return res.body.reminder.id;
}
const titles = (body: { reminders: { title: string }[] }) => body.reminders.map((r) => r.title).sort();

describe("Reminder Detail authorisation", () => {
  it("sender and (once due) recipient can open it; a third user gets 404, same as a missing id", async () => {
    const id = await send(a, bId, "For Bilal");
    s.clock.advance(60_000);
    new Scheduler(s.ctx).tick();
    expect((await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).status).toBe(200);
    expect((await request(s.app).get(`/api/reminders/${id}`).set("Cookie", b)).status).toBe(200);
    const third = await request(s.app).get(`/api/reminders/${id}`).set("Cookie", c);
    const missing = await request(s.app).get(`/api/reminders/${crypto.randomUUID()}`).set("Cookie", c);
    expect(third.status).toBe(404);
    expect(third.body).toEqual(missing.body);
    expect((await request(s.app).get(`/api/reminders/not-a-uuid`).set("Cookie", c)).status).toBe(404);
    expect((await request(s.app).get(`/api/reminders/${id}`)).status).toBe(401);
  });

  it("detail carries the data the timeline needs (attempts with push status and reason)", async () => {
    const id = await send(a, bId, "For Bilal");
    s.clock.advance(60_000);
    new Scheduler(s.ctx).tick();
    const r = (await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).body.reminder;
    expect(r).toMatchObject({ role: "sent", title: "For Bilal", status: "Scheduled", durationMs: 2000, sender: { id: aId }, recipient: { id: bId } });
    expect(r.attempts[0]).toHaveProperty("notifiedAt");
    expect(r.attempts[0]).toHaveProperty("pushStatus");
    expect(r.attempts[0]).toHaveProperty("pushDetail");
  });
});

describe("per-contact history (?with=)", () => {
  it("shows only reminders between me and that contact, both directions, never a third person's", async () => {
    await send(a, bId, "A to B");
    await send(a, cId, "A to C");
    await send(b, aId, "B to A");
    s.clock.advance(60_000);
    const withB = await request(s.app).get(`/api/reminders?with=${bId}`).set("Cookie", a);
    expect(titles(withB.body)).toEqual(["A to B", "B to A"]);
    expect(titles((await request(s.app).get(`/api/reminders?with=${bId}&role=sent`).set("Cookie", a)).body)).toEqual(["A to B"]);
    expect(titles((await request(s.app).get(`/api/reminders?with=${bId}&role=received`).set("Cookie", a)).body)).toEqual(["B to A"]);
    // C asking about A sees nothing of A and B's reminders.
    expect((await request(s.app).get(`/api/reminders?with=${aId}`).set("Cookie", c)).body.reminders.map((r: { title: string }) => r.title)).toEqual(["A to C"]);
  });

  it("does not reveal a contact's future reminders to me before they are due", async () => {
    await send(b, aId, "Future for A", 10 * 60_000);
    expect((await request(s.app).get(`/api/reminders?with=${bId}`).set("Cookie", a)).body.reminders).toEqual([]);
  });

  it("ignores a malformed with= value instead of erroring", async () => {
    await send(a, bId, "A to B");
    const res = await request(s.app).get(`/api/reminders?with=' OR 1=1 --`).set("Cookie", a);
    expect(res.status).toBe(200);
    expect(titles(res.body)).toEqual(["A to B"]);
  });
});
