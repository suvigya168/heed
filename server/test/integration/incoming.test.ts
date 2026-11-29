import crypto from "node:crypto";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scheduler } from "../../src/scheduler/scheduler.js";
import { makeServer, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";

let s: TestServer;
let sched: Scheduler;
let a: string;
let b: string;
let bId: string;

beforeEach(async () => {
  s = makeServer({ timing: { ringTimeoutMs: 2_000 } });
  sched = new Scheduler(s.ctx);
  a = await signUp(s, A, "Asha");
  b = await signUp(s, B, "Bilal");
  bId = (await request(s.app).get("/api/me").set("Cookie", b)).body.user.id;
  await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }] });
});
afterEach(() => s.close());

async function due(): Promise<{ id: string; attemptId: string }> {
  const audio = crypto.randomBytes(1000);
  audio.writeUInt32BE(0x1a45dfa3, 0);
  const res = await request(s.app)
    .post("/api/reminders")
    .set("Cookie", a)
    .field("recipientId", bId)
    .field("title", "t")
    .field("scheduledAt", String(s.clock.t + 60_000))
    .field("mimeType", "audio/webm")
    .field("durationMs", "3000")
    .field("clientRequestId", crypto.randomUUID())
    .attach("audio", audio, { filename: "r.webm", contentType: "audio/webm" });
  s.clock.advance(60_000);
  sched.tick();
  return { id: res.body.reminder.id, attemptId: res.body.reminder.attempts[0].id };
}
const act = (cookie: string, attemptId: string, action: string) => request(s.app).post(`/api/attempts/${attemptId}/${action}`).set("Cookie", cookie);
const status = async (id: string) => (await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).body.reminder;
const reconcile = (cookie: string) => request(s.app).get("/api/incoming?reconcile=1").set("Cookie", cookie);

describe("ringtone settings on the account", () => {
  it("defaults, saves, validates, and are per user", async () => {
    const me = await request(s.app).get("/api/me").set("Cookie", b);
    expect(me.body.user.ringtone).toEqual({ preset: "chime", pitch: 0, speed: 1, pattern: 2, volume: 0.8 });

    const tone = { preset: "bell", pitch: -3, speed: 1.5, pattern: 3, volume: 0.4 };
    const saved = await request(s.app).patch("/api/me").set("Cookie", b).send({ ringtone: tone });
    expect(saved.status).toBe(200);
    expect(saved.body.user.ringtone).toEqual(tone);
    expect(saved.body.user.displayName).toBe("Bilal"); // name untouched

    // Follows the account: a fresh session (another device) sees the same settings.
    const otherDevice = await signUp(s, B);
    expect((await request(s.app).get("/api/me").set("Cookie", otherDevice)).body.user.ringtone).toEqual(tone);
    // Another user is unaffected.
    expect((await request(s.app).get("/api/me").set("Cookie", a)).body.user.ringtone.preset).toBe("chime");

    for (const bad of [
      { ...tone, preset: "siren" },
      { ...tone, pitch: 12 },
      { ...tone, speed: 5 },
      { ...tone, pattern: 0 },
      { ...tone, volume: 2 },
    ]) {
      expect((await request(s.app).patch("/api/me").set("Cookie", b).send({ ringtone: bad })).status).toBe(400);
    }
    expect((await request(s.app).patch("/api/me").set("Cookie", b).send({})).status).toBe(400);
    expect((await request(s.app).patch("/api/me").set("Cookie", b).send({ photoPath: "/etc/passwd" })).status).toBe(400);
  });
});

describe("appearance (theme) on the account", () => {
  it("defaults to system, saves light/dark/system, rejects anything else, and is per user", async () => {
    expect((await request(s.app).get("/api/me").set("Cookie", b)).body.user.theme).toBe("system");
    for (const theme of ["dark", "light", "system"]) {
      const res = await request(s.app).patch("/api/me").set("Cookie", b).send({ theme });
      expect(res.status).toBe(200);
      expect(res.body.user.theme).toBe(theme);
    }
    await request(s.app).patch("/api/me").set("Cookie", b).send({ theme: "dark" });
    const otherDevice = await signUp(s, B);
    expect((await request(s.app).get("/api/me").set("Cookie", otherDevice)).body.user.theme).toBe("dark");
    expect((await request(s.app).get("/api/me").set("Cookie", a)).body.user.theme).toBe("system");
    expect((await request(s.app).patch("/api/me").set("Cookie", b).send({ theme: "neon" })).status).toBe(400);
    expect((await request(s.app).get("/api/me").set("Cookie", b)).body.user.displayName).toBe("Bilal");
  });
});

describe("interface language on the account", () => {
  it("is unset by default, saves any of the 10 languages, rejects others", async () => {
    expect((await request(s.app).get("/api/me").set("Cookie", b)).body.user.language).toBeNull();
    for (const language of ["hi", "ur", "ml", "mr", "en"]) {
      expect((await request(s.app).patch("/api/me").set("Cookie", b).send({ language })).body.user.language).toBe(language);
    }
    expect((await request(s.app).patch("/api/me").set("Cookie", b).send({ language: "fr" })).status).toBe(400);
  });
});

describe("interrupt on refresh (reconcile on load)", () => {
  it("a refresh mid-playback marks the attempt Interrupted", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    const r = await reconcile(b);
    expect(r.body.reconciled).toBe(1);
    expect(r.body.current).toBeNull();
    const rem = await status(id);
    expect(rem.status).toBe("Interrupted");
    expect(rem.attempts[0]).toMatchObject({ outcome: "Interrupted" });
  });

  it("a refresh after a full listen keeps Played and frees the session; Heeded still works from Pending", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    await act(b, attemptId, "playback-complete");
    await reconcile(b);
    const rem = await status(id);
    expect(rem.status).toBe("Played");
    expect(rem.attempts[0].closedAt).not.toBeNull();
    expect((await act(b, attemptId, "heeded")).body.reminder.status).toBe("Heeded");
  });

  it("an unanswered ring is left alone so it resumes with the remaining time", async () => {
    const { id, attemptId } = await due();
    const shown = await act(b, attemptId, "shown");
    s.clock.advance(500);
    const r = await reconcile(b);
    expect(r.body.reconciled).toBe(0);
    expect(r.body.current.attempt.id).toBe(attemptId);
    expect(r.body.current.attempt.shownAt).toBe(shown.body.reminder.attempts[0].shownAt);
    expect(r.body.serverNow - r.body.current.attempt.shownAt).toBe(500);
    expect((await status(id)).status).toBe("Delivered");
  });

  it("the sendBeacon path: POST /interrupt with no body works", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    const res = await request(s.app).post(`/api/attempts/${attemptId}/interrupt`).set("Cookie", b).set("Content-Type", "text/plain").send("");
    expect(res.status).toBe(200);
    expect((await status(id)).status).toBe("Interrupted");
  });

  it("reconcile only touches the caller's own sessions", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    await act(b, attemptId, "accept");
    expect((await reconcile(a)).body.reconciled).toBe(0);
    expect((await status(id)).status).toBe("Delivered");
  });
});

describe("Listen from Pending", () => {
  it("starts a recipient attempt for Missed; a refresh during it interrupts it; Listen again works", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    s.clock.advance(2_000);
    sched.tick();
    expect((await status(id)).status).toBe("Missed");

    const l1 = await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", b);
    expect(l1.status).toBe(201);
    expect((await request(s.app).get("/api/incoming").set("Cookie", b)).body.current.attempt.id).toBe(l1.body.attemptId);
    await reconcile(b);
    expect((await status(id)).status).toBe("Interrupted");

    const l2 = await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", b);
    expect(l2.status).toBe(201);
    const rem = await status(id);
    expect(rem.attempts.map((x: { attemptNo: number; initiatedBy: string }) => `${x.attemptNo}:${x.initiatedBy}`)).toEqual([
      "1:scheduler",
      "2:recipient",
      "3:recipient",
    ]);
  });

  it("is refused for Played (use plain playback), for a live session, and for the sender", async () => {
    const { id, attemptId } = await due();
    await act(b, attemptId, "shown");
    expect((await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", b)).status).toBe(409); // Delivered, open
    await act(b, attemptId, "accept");
    await act(b, attemptId, "playback-complete");
    await act(b, attemptId, "interrupt");
    expect((await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", b)).status).toBe(409); // Played
    expect((await request(s.app).post(`/api/reminders/${id}/listen`).set("Cookie", a)).status).toBe(404); // sender
  });
});
