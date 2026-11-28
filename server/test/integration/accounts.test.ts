import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeServer, sessionCookie, signUp, type TestServer } from "../helpers.js";

const A = "+919876500001";
const B = "+919876500002";
const C = "+919876500003";

let s: TestServer;
beforeEach(() => {
  s = makeServer();
});
afterEach(() => s.close());

describe("sign-up with demo OTP", () => {
  it("returns the code only in demo mode, labelled as no SMS sent", async () => {
    const res = await request(s.app).post("/api/auth/request-otp").send({ phone: "98765 00001" });
    expect(res.status).toBe(200);
    expect(res.body.phone).toBe(A);
    expect(res.body.delivery).toBe("demo");
    expect(res.body.demoCode).toMatch(/^\d{6}$/);
    expect(res.body.message).toBe("DEMO MODE: no SMS was sent");
  });

  it("signs up, needs a profile, then has one; account is a demo account", async () => {
    const otp = await request(s.app).post("/api/auth/request-otp").send({ phone: A });
    const ver = await request(s.app).post("/api/auth/verify-otp").send({ phone: A, code: otp.body.demoCode });
    expect(ver.status).toBe(200);
    expect(ver.body.needsProfile).toBe(true);
    expect(ver.body.user.authMode).toBe("demo");
    const cookie = sessionCookie(ver.headers["set-cookie"]);
    expect(ver.headers["set-cookie"][0]).toMatch(/HttpOnly/i);

    const empty = await request(s.app).patch("/api/me").set("Cookie", cookie).send({ displayName: "   " });
    expect(empty.status).toBe(400);

    const named = await request(s.app).patch("/api/me").set("Cookie", cookie).send({ displayName: "  Asha  " });
    expect(named.status).toBe(200);
    expect(named.body.user.displayName).toBe("Asha");

    const me = await request(s.app).get("/api/me").set("Cookie", cookie);
    expect(me.body).toMatchObject({ needsProfile: false, user: { phone: A, displayName: "Asha", authMode: "demo" } });
  });

  it("signing in again with the same number reuses the account", async () => {
    const first = await signUp(s, A, "Asha");
    const second = await signUp(s, A);
    const me1 = await request(s.app).get("/api/me").set("Cookie", first);
    const me2 = await request(s.app).get("/api/me").set("Cookie", second);
    expect(me2.body.user.id).toBe(me1.body.user.id);
    expect(me2.body.needsProfile).toBe(false);
  });

  it("rejects an invalid number and a wrong code", async () => {
    expect((await request(s.app).post("/api/auth/request-otp").send({ phone: "12345" })).body.error).toBe("invalid_phone");
    await request(s.app).post("/api/auth/request-otp").send({ phone: A });
    const bad = await request(s.app).post("/api/auth/verify-otp").send({ phone: A, code: "999999x" });
    expect(bad.status).toBe(400);
  });

  it("enforces the resend cooldown over HTTP", async () => {
    await request(s.app).post("/api/auth/request-otp").send({ phone: A });
    const again = await request(s.app).post("/api/auth/request-otp").send({ phone: A });
    expect(again.status).toBe(429);
    expect(again.body.error).toBe("cooldown");
    expect(again.body.retryAfterSec).toBe(30);
    expect(again.headers["retry-after"]).toBe("30");
  });

  it("rate limits OTP requests per phone number", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await request(s.app).post("/api/auth/request-otp").send({ phone: A })).status).toBe(200);
      s.clock.advance(31_000);
    }
    const blocked = await request(s.app).post("/api/auth/request-otp").send({ phone: A });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe("rate_limited");
  });

  it("rate limits OTP requests per IP across numbers", async () => {
    let status = 200;
    for (let i = 0; i < 21; i++) {
      const phone = `+9198765${String(10000 + i)}`;
      status = (await request(s.app).post("/api/auth/request-otp").send({ phone })).status;
    }
    expect(status).toBe(429);
  });
});

describe("SMS not configured", () => {
  it("refuses to pretend a code was sent", async () => {
    const t = makeServer({ env: { SMS_PROVIDER: "msg91", SMS_API_KEY: "x" } });
    const cfg = await request(t.app).get("/api/auth/config");
    expect(cfg.body.smsMode).toBe("not_configured");
    const res = await request(t.app).post("/api/auth/request-otp").send({ phone: A });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("sms_not_configured");
    expect(res.body.message).toContain("SMS provider not configured");
    expect(res.body.demoCode).toBeUndefined();
    expect(t.ctx.db.prepare("SELECT COUNT(*) n FROM otps").get()).toEqual({ n: 0 });
    t.close();
  });
});

describe("sessions", () => {
  it("survive a server restart (same DATA_DIR, new process state)", async () => {
    const cookie = await signUp(s, A, "Asha");
    const secretBefore = fs.readFileSync(path.join(s.dataDir, "secrets.json"), "utf8");
    s.close();

    s = makeServer({ dataDir: s.dataDir });
    expect(fs.readFileSync(path.join(s.dataDir, "secrets.json"), "utf8")).toBe(secretBefore);
    const me = await request(s.app).get("/api/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.displayName).toBe("Asha");
  });

  it("logout revokes the session on the server, not just the cookie", async () => {
    const cookie = await signUp(s, A, "Asha");
    const out = await request(s.app).post("/api/auth/logout").set("Cookie", cookie);
    expect(out.status).toBe(200);
    expect(String(out.headers["set-cookie"])).toMatch(/heed_session=;/);
    // Replaying the old cookie must fail.
    expect((await request(s.app).get("/api/me").set("Cookie", cookie)).status).toBe(401);
    expect(s.ctx.db.prepare("SELECT COUNT(*) n FROM sessions").get()).toEqual({ n: 0 });
  });

  it("logging out one device keeps the other signed in", async () => {
    const phone1 = await signUp(s, A, "Asha");
    const phone2 = await signUp(s, A);
    await request(s.app).post("/api/auth/logout").set("Cookie", phone1);
    expect((await request(s.app).get("/api/me").set("Cookie", phone2)).status).toBe(200);
  });

  it("rejects missing, forged and tampered cookies", async () => {
    const cookie = await signUp(s, A, "Asha");
    expect((await request(s.app).get("/api/me")).status).toBe(401);
    const [name, value] = cookie.split("=");
    const [token, sig] = decodeURIComponent(value).split(".");
    const forged = `${name}=${crypto.randomBytes(32).toString("base64url")}.${sig}`;
    const tampered = `${name}=${token}.${sig.slice(0, -2)}AA`;
    expect((await request(s.app).get("/api/me").set("Cookie", forged)).status).toBe(401);
    expect((await request(s.app).get("/api/me").set("Cookie", tampered)).status).toBe(401);
  });

  it("does not store the raw session token", async () => {
    const cookie = await signUp(s, A, "Asha");
    const token = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
    const rows = s.ctx.db.prepare("SELECT id FROM sessions").all() as { id: string }[];
    expect(rows.map((r) => r.id)).not.toContain(token);
  });

  it("expires after 180 days", async () => {
    const cookie = await signUp(s, A, "Asha");
    s.clock.advance(181 * 24 * 60 * 60 * 1000);
    expect((await request(s.app).get("/api/me").set("Cookie", cookie)).status).toBe(401);
  });
});

describe("isolation between users", () => {
  it("each session sees only its own account", async () => {
    const a = await signUp(s, A, "Asha");
    const b = await signUp(s, B, "Bilal");
    const meA = await request(s.app).get("/api/me").set("Cookie", a);
    const meB = await request(s.app).get("/api/me").set("Cookie", b);
    expect(meA.body.user.phone).toBe(A);
    expect(meB.body.user.phone).toBe(B);
    expect(JSON.stringify(meA.body)).not.toContain(B);
    expect(JSON.stringify(meB.body)).not.toContain("Asha");

    await request(s.app).patch("/api/me").set("Cookie", a).send({ displayName: "Asha K" });
    expect((await request(s.app).get("/api/me").set("Cookie", b)).body.user.displayName).toBe("Bilal");
  });

  it("every /api/me method needs a session", async () => {
    expect((await request(s.app).get("/api/me")).status).toBe(401);
    expect((await request(s.app).patch("/api/me").send({ displayName: "X" })).status).toBe(401);
    expect((await request(s.app).delete("/api/me").send({ confirm: true })).status).toBe(401);
  });
});

describe("delete account", () => {
  function insertReminder(sender: string, recipient: string, audioFile: string) {
    const id = crypto.randomUUID();
    fs.writeFileSync(path.join(s.ctx.dirs.audio, audioFile), "fake-audio");
    s.ctx.db
      .prepare(
        `INSERT INTO reminders (id, senderId, recipientId, title, audioPath, mimeType, durationMs, scheduledAt, status, createdAt)
         VALUES (?, ?, ?, 't', ?, 'audio/webm', 1000, 0, 'Scheduled', 0)`,
      )
      .run(id, sender, recipient, audioFile);
    s.ctx.db
      .prepare(
        "INSERT INTO delivery_attempts (id, reminderId, attemptNo, initiatedBy, createdAt) VALUES (?, ?, 1, 'scheduler', 0)",
      )
      .run(crypto.randomUUID(), id);
    return id;
  }

  async function idOf(cookie: string): Promise<string> {
    return (await request(s.app).get("/api/me").set("Cookie", cookie)).body.user.id;
  }

  it("needs explicit confirmation", async () => {
    const a = await signUp(s, A, "Asha");
    expect((await request(s.app).delete("/api/me").set("Cookie", a).send({})).status).toBe(400);
    expect((await request(s.app).get("/api/me").set("Cookie", a)).status).toBe(200);
  });

  it("removes the user, sessions, contacts, push subscriptions, reminders and audio; leaves others alone", async () => {
    const a = await signUp(s, A, "Asha");
    const a2 = await signUp(s, A); // second device
    const b = await signUp(s, B, "Bilal");
    const c = await signUp(s, C, "Chitra");
    const [aId, bId, cId] = [await idOf(a), await idOf(b), await idOf(c)];

    insertReminder(aId, bId, "a-to-b.webm");
    insertReminder(cId, aId, "c-to-a.webm");
    const keep = insertReminder(bId, cId, "b-to-c.webm");
    const db = s.ctx.db;
    db.prepare("INSERT INTO contacts (id, ownerId, name, phone, createdAt) VALUES (?, ?, 'B', ?, 0)").run("k1", aId, B);
    db.prepare("INSERT INTO contacts (id, ownerId, name, phone, createdAt) VALUES (?, ?, 'A', ?, 0)").run("k2", bId, A);
    db.prepare("INSERT INTO push_subscriptions (id, userId, endpoint, keys, createdAt) VALUES ('p1', ?, 'https://push/1', '{}', 0)").run(aId);

    const del = await request(s.app).delete("/api/me").set("Cookie", a).send({ confirm: true });
    expect(del.status).toBe(200);
    expect(del.body.deletedReminders).toBe(2);

    const count = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { n: number }).n;
    expect(count("SELECT COUNT(*) n FROM users WHERE id = ?", aId)).toBe(0);
    expect(count("SELECT COUNT(*) n FROM sessions WHERE userId = ?", aId)).toBe(0);
    expect(count("SELECT COUNT(*) n FROM contacts WHERE ownerId = ?", aId)).toBe(0);
    expect(count("SELECT COUNT(*) n FROM push_subscriptions WHERE userId = ?", aId)).toBe(0);
    expect(count("SELECT COUNT(*) n FROM reminders WHERE senderId = ? OR recipientId = ?", aId, aId)).toBe(0);
    expect(count("SELECT COUNT(*) n FROM delivery_attempts")).toBe(1);
    expect(fs.existsSync(path.join(s.ctx.dirs.audio, "a-to-b.webm"))).toBe(false);
    expect(fs.existsSync(path.join(s.ctx.dirs.audio, "c-to-a.webm"))).toBe(false);

    // Other users and their data are untouched (B's own address-book entry for A stays B's).
    expect(fs.existsSync(path.join(s.ctx.dirs.audio, "b-to-c.webm"))).toBe(true);
    expect(count("SELECT COUNT(*) n FROM reminders WHERE id = ?", keep)).toBe(1);
    expect(count("SELECT COUNT(*) n FROM contacts WHERE ownerId = ?", bId)).toBe(1);
    expect((await request(s.app).get("/api/me").set("Cookie", b)).status).toBe(200);

    // Both of A's devices are signed out.
    expect((await request(s.app).get("/api/me").set("Cookie", a)).status).toBe(401);
    expect((await request(s.app).get("/api/me").set("Cookie", a2)).status).toBe(401);

    // The number can sign up again as a brand-new account.
    const again = await signUp(s, A);
    const fresh = await request(s.app).get("/api/me").set("Cookie", again);
    expect(fresh.body.user.id).not.toBe(aId);
    expect(fresh.body.needsProfile).toBe(true);
  });
});
