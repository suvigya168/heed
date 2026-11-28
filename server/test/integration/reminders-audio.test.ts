import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeServer, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";
const C = "+919876500003";

/** A fake but correctly-headed WebM file with distinct bytes throughout. */
function webm(size = 5000): Buffer {
  const buf = crypto.randomBytes(size);
  buf.writeUInt32BE(0x1a45dfa3, 0);
  return buf;
}

let s: TestServer;
let a: string;
let b: string;
let c: string;
let bId: string;

beforeEach(async () => {
  s = makeServer();
  a = await signUp(s, A, "Asha");
  b = await signUp(s, B, "Bilal");
  c = await signUp(s, C, "Chitra");
  bId = (await request(s.app).get("/api/me").set("Cookie", b)).body.user.id;
  await request(s.app).post("/api/contacts").set("Cookie", a).send({ contacts: [{ name: "Bilal", phone: B }] });
});
afterEach(() => s.close());

function upload(cookie: string, over: Record<string, string | number> = {}, audio: Buffer | null = webm()) {
  const fields: Record<string, string | number> = {
    recipientId: bId,
    title: "Take your medicine",
    scheduledAt: s.clock.t + 60 * 60 * 1000,
    mimeType: "audio/webm;codecs=opus",
    durationMs: 4200,
    clientRequestId: crypto.randomUUID(),
    ...over,
  };
  let req = request(s.app).post("/api/reminders").set("Cookie", cookie);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, String(v));
  if (audio) req = req.attach("audio", audio, { filename: "rec.webm", contentType: "audio/webm" });
  return req;
}

const count = (sql: string) => (s.ctx.db.prepare(sql).get() as { n: number }).n;

describe("upload", () => {
  it("creates one reminder with attempt 1 and stores the audio byte for byte", async () => {
    const audio = webm(8000);
    const res = await upload(a, {}, audio);
    expect(res.status).toBe(201);
    const r = res.body.reminder;
    expect(r).toMatchObject({
      role: "sent",
      title: "Take your medicine",
      status: "Scheduled",
      durationMs: 4200,
      mimeType: "audio/webm;codecs=opus",
      recipient: { id: bId, displayName: "Bilal" },
    });
    expect(r.attempts).toHaveLength(1);
    expect(r.attempts[0]).toMatchObject({ attemptNo: 1, shownAt: null, pushStatus: "none" });
    expect(JSON.stringify(r)).not.toContain("audioPath");

    const files = fs.readdirSync(s.ctx.dirs.audio);
    expect(files).toEqual([`${r.id}.webm`]);
    expect(fs.readFileSync(path.join(s.ctx.dirs.audio, files[0])).equals(audio)).toBe(true);
    expect(fs.readdirSync(s.ctx.dirs.tmp)).toEqual([]);
  });

  it("rejects a repeated clientRequestId with 409 and keeps exactly one reminder and one file", async () => {
    const id = crypto.randomUUID();
    const first = await upload(a, { clientRequestId: id });
    const second = await upload(a, { clientRequestId: id });
    expect(second.status).toBe(409);
    expect(second.body.reminderId).toBe(first.body.reminder.id);
    expect(count("SELECT COUNT(*) n FROM reminders")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM delivery_attempts")).toBe(1);
    expect(fs.readdirSync(s.ctx.dirs.audio)).toHaveLength(1);
    expect(fs.readdirSync(s.ctx.dirs.tmp)).toEqual([]);
  });

  it.each([
    [999, 400],
    [1000, 201],
    [120_000, 201],
    [120_001, 400],
  ])("duration %s ms -> %s", async (durationMs, status) => {
    const res = await upload(a, { durationMs });
    expect(res.status).toBe(status);
    if (status === 400) expect(res.body.error).toBe("invalid_duration");
  });

  it("rejects missing audio, unsupported types, and bytes that don't match the declared type", async () => {
    expect((await upload(a, {}, null)).body.error).toBe("audio_missing");
    expect((await upload(a, { mimeType: "text/html" })).body.error).toBe("unsupported_audio");
    expect((await upload(a, { mimeType: "audio/mp4" })).body.error).toBe("invalid_audio");
    expect((await upload(a, {}, Buffer.from("<html>not audio</html>"))).body.error).toBe("invalid_audio");
    expect(count("SELECT COUNT(*) n FROM reminders")).toBe(0);
    expect(fs.readdirSync(s.ctx.dirs.audio)).toEqual([]);
    expect(fs.readdirSync(s.ctx.dirs.tmp)).toEqual([]);
  });

  it("rejects files over 10 MB", async () => {
    const res = await upload(a, {}, webm(10 * 1024 * 1024 + 1));
    expect(res.status).toBe(413);
    expect(fs.readdirSync(s.ctx.dirs.tmp)).toEqual([]);
  });

  it("rejects past times and recipients who are not the sender's On Heed contacts", async () => {
    expect((await upload(a, { scheduledAt: s.clock.t + 1000 })).body.error).toBe("time_passed");
    const cId = (await request(s.app).get("/api/me").set("Cookie", c)).body.user.id;
    expect((await upload(a, { recipientId: cId })).body.error).toBe("invalid_recipient");
    const aId = (await request(s.app).get("/api/me").set("Cookie", a)).body.user.id;
    expect((await upload(a, { recipientId: aId })).body.error).toBe("invalid_recipient");
    expect(count("SELECT COUNT(*) n FROM reminders")).toBe(0);
  });

  it("needs a session", async () => {
    const res = await request(s.app).post("/api/reminders").attach("audio", webm(), "rec.webm");
    expect(res.status).toBe(401);
  });
});

describe("audio streaming", () => {
  let id: string;
  let audio: Buffer;
  beforeEach(async () => {
    audio = webm(10_000);
    id = (await upload(a, {}, audio)).body.reminder.id;
    s.clock.advance(60 * 60 * 1000); // now due, so the recipient may see it
  });

  it("hides a reminder (and its audio) from the recipient until it is due", async () => {
    const later = (await upload(a, { scheduledAt: s.clock.t + 10 * 60 * 1000 })).body.reminder.id;
    expect((await request(s.app).get(`/api/reminders/${later}`).set("Cookie", b)).status).toBe(404);
    expect((await request(s.app).get(`/api/reminders/${later}/audio`).set("Cookie", b)).status).toBe(404);
    expect((await request(s.app).get(`/api/reminders/${later}/audio`).set("Cookie", a)).status).toBe(200);
    const ids = (await request(s.app).get("/api/reminders").set("Cookie", b)).body.reminders.map((r: { id: string }) => r.id);
    expect(ids).toEqual([id]);
  });

  it("serves the full file to the sender and the recipient with the stored type", async () => {
    for (const cookie of [a, b]) {
      const res = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", cookie).buffer(true).parse(binary);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("audio/webm;codecs=opus");
      expect(res.headers["accept-ranges"]).toBe("bytes");
      expect(res.headers["content-length"]).toBe("10000");
      expect((res.body as Buffer).equals(audio)).toBe(true);
    }
  });

  it("supports byte ranges", async () => {
    const part = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b).set("Range", "bytes=100-199").buffer(true).parse(binary);
    expect(part.status).toBe(206);
    expect(part.headers["content-range"]).toBe("bytes 100-199/10000");
    expect((part.body as Buffer).equals(audio.subarray(100, 200))).toBe(true);

    const tail = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b).set("Range", "bytes=-500").buffer(true).parse(binary);
    expect(tail.status).toBe(206);
    expect((tail.body as Buffer).equals(audio.subarray(9500))).toBe(true);

    const open = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b).set("Range", "bytes=9990-").buffer(true).parse(binary);
    expect(open.headers["content-range"]).toBe("bytes 9990-9999/10000");
    expect((open.body as Buffer).length).toBe(10);

    const bad = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b).set("Range", "bytes=20000-");
    expect(bad.status).toBe(416);
    expect(bad.headers["content-range"]).toBe("bytes */10000");
  });

  it("gives a third user the same 404 as a reminder that does not exist", async () => {
    const theirs = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", c);
    const missing = await request(s.app).get(`/api/reminders/${crypto.randomUUID()}/audio`).set("Cookie", c);
    expect(theirs.status).toBe(404);
    expect(theirs.body).toEqual(missing.body);
    expect((await request(s.app).get(`/api/reminders/${id}`).set("Cookie", c)).status).toBe(404);
    expect((await request(s.app).get(`/api/reminders/${id}/audio`)).status).toBe(401);
    const list = await request(s.app).get("/api/reminders").set("Cookie", c);
    expect(list.body.reminders).toEqual([]);
  });

  it("reports a missing file as a clear 404, not a crash", async () => {
    fs.rmSync(path.join(s.ctx.dirs.audio, `${id}.webm`));
    const res = await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("audio_missing");
  });

  it("listening never changes status or attempts", async () => {
    const before = JSON.stringify((await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).body.reminder);
    await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b);
    await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", b).set("Range", "bytes=0-10");
    const after = JSON.stringify((await request(s.app).get(`/api/reminders/${id}`).set("Cookie", a)).body.reminder);
    expect(after).toBe(before);
  });

  it("lists sent and received reminders by role", async () => {
    expect((await request(s.app).get("/api/reminders?role=sent").set("Cookie", a)).body.reminders).toHaveLength(1);
    expect((await request(s.app).get("/api/reminders?role=received").set("Cookie", a)).body.reminders).toHaveLength(0);
    const bRecv = (await request(s.app).get("/api/reminders?role=received").set("Cookie", b)).body.reminders;
    expect(bRecv).toHaveLength(1);
    expect(bRecv[0]).toMatchObject({ role: "received", sender: { displayName: "Asha" } });
  });

  it("deleting the recipient's account removes the audio file", async () => {
    await request(s.app).delete("/api/me").set("Cookie", b).send({ confirm: true });
    expect(fs.readdirSync(s.ctx.dirs.audio)).toEqual([]);
    expect((await request(s.app).get(`/api/reminders/${id}/audio`).set("Cookie", a)).status).toBe(404);
  });
});

function binary(res: NodeJS.ReadableStream & { setEncoding?: (e: string) => void }, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on("data", (d: Buffer) => chunks.push(d));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}
