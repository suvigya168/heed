import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  checkOtp,
  codeMatches,
  generateCode,
  hashCode,
  newSalt,
  resendWaitMs,
  type OtpRow,
} from "../../src/domain/otp.js";
import { issueOtp, verifyOtp } from "../../src/services/otpService.js";
import { makeServer, type TestServer } from "../helpers.js";

function row(over: Partial<OtpRow> = {}): OtpRow {
  const salt = newSalt();
  return {
    id: "x",
    phone: "+919876543210",
    codeHash: hashCode("123456", salt),
    salt,
    expiresAt: 1_000_000,
    attempts: 0,
    consumedAt: null,
    createdAt: 1_000_000 - OTP_TTL_MS,
    ...over,
  };
}

describe("OTP generation and hashing", () => {
  it("generates 6-digit codes", () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });

  it("is not constant", () => {
    const codes = new Set(Array.from({ length: 50 }, generateCode));
    expect(codes.size).toBeGreaterThan(40);
  });

  it("hashes with a salt: same code, different salts, different hashes", () => {
    const a = hashCode("123456", newSalt());
    const b = hashCode("123456", newSalt());
    expect(a).not.toBe(b);
    expect(a).not.toContain("123456");
  });

  it("matches only the right code", () => {
    const salt = newSalt();
    const h = hashCode("482913", salt);
    expect(codeMatches("482913", salt, h)).toBe(true);
    expect(codeMatches("482914", salt, h)).toBe(false);
    expect(codeMatches("48291", salt, h)).toBe(false);
    expect(codeMatches("abcdef", salt, h)).toBe(false);
  });
});

describe("checkOtp (pure rules)", () => {
  it("accepts the right code before expiry", () => {
    expect(checkOtp(row(), "123456", 999_999)).toEqual({ ok: true });
  });

  it("expires at exactly 5 minutes", () => {
    const r = row({ createdAt: 0, expiresAt: OTP_TTL_MS });
    expect(checkOtp(r, "123456", OTP_TTL_MS - 1).ok).toBe(true);
    expect(checkOtp(r, "123456", OTP_TTL_MS)).toEqual({ ok: false, reason: "expired" });
  });

  it("counts down tries and locks on the 5th wrong one", () => {
    expect(checkOtp(row({ attempts: 0 }), "000000", 0)).toEqual({ ok: false, reason: "invalid", attemptsLeft: 4 });
    expect(checkOtp(row({ attempts: 3 }), "000000", 0)).toEqual({ ok: false, reason: "invalid", attemptsLeft: 1 });
    expect(checkOtp(row({ attempts: 4 }), "000000", 0)).toEqual({ ok: false, reason: "locked" });
  });

  it("stays locked even for the right code", () => {
    expect(checkOtp(row({ attempts: OTP_MAX_ATTEMPTS }), "123456", 0)).toEqual({ ok: false, reason: "locked" });
  });

  it("rejects a consumed or missing code", () => {
    expect(checkOtp(row({ consumedAt: 5 }), "123456", 0)).toEqual({ ok: false, reason: "no_code" });
    expect(checkOtp(undefined, "123456", 0)).toEqual({ ok: false, reason: "no_code" });
  });

  it("enforces a 30 second resend cooldown", () => {
    const r = row({ createdAt: 10_000 });
    expect(resendWaitMs(undefined, 0)).toBe(0);
    expect(resendWaitMs(r, 10_000)).toBe(OTP_RESEND_COOLDOWN_MS);
    expect(resendWaitMs(r, 10_000 + OTP_RESEND_COOLDOWN_MS - 1)).toBe(1);
    expect(resendWaitMs(r, 10_000 + OTP_RESEND_COOLDOWN_MS)).toBe(0);
  });
});

describe("OTP service (with the database)", () => {
  let s: TestServer;
  const phone = "+919876543210";
  beforeEach(() => {
    s = makeServer();
  });
  afterEach(() => s.close());

  it("stores only a salted hash, never the plain code", () => {
    const issued = issueOtp(s.ctx, phone);
    if (!issued.ok) throw new Error("not issued");
    const stored = s.ctx.db.prepare("SELECT * FROM otps").all() as OtpRow[];
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(issued.code);
    expect(stored[0].codeHash).toBe(hashCode(issued.code, stored[0].salt));
  });

  it("locks after 5 wrong tries; the right code then fails until a new one is requested", () => {
    const issued = issueOtp(s.ctx, phone);
    if (!issued.ok) throw new Error("not issued");
    const wrong = issued.code === "000000" ? "111111" : "000000";
    const results = Array.from({ length: 5 }, () => verifyOtp(s.ctx, phone, wrong));
    expect(results.slice(0, 4).map((r) => !r.ok && r.reason)).toEqual(["invalid", "invalid", "invalid", "invalid"]);
    expect(results[4]).toEqual({ ok: false, reason: "locked" });
    expect(verifyOtp(s.ctx, phone, issued.code)).toEqual({ ok: false, reason: "locked" });

    s.clock.advance(OTP_RESEND_COOLDOWN_MS);
    const fresh = issueOtp(s.ctx, phone);
    if (!fresh.ok) throw new Error("not reissued");
    expect(verifyOtp(s.ctx, phone, fresh.code)).toEqual({ ok: true });
  });

  it("refuses a resend inside 30 seconds and allows it after", () => {
    expect(issueOtp(s.ctx, phone).ok).toBe(true);
    s.clock.advance(29_000);
    const early = issueOtp(s.ctx, phone);
    expect(early).toEqual({ ok: false, reason: "cooldown", retryAfterMs: 1_000 });
    s.clock.advance(1_000);
    expect(issueOtp(s.ctx, phone).ok).toBe(true);
  });

  it("a new code replaces the old one", () => {
    const first = issueOtp(s.ctx, phone);
    s.clock.advance(OTP_RESEND_COOLDOWN_MS);
    const second = issueOtp(s.ctx, phone);
    if (!first.ok || !second.ok) throw new Error("not issued");
    if (first.code !== second.code) {
      expect(verifyOtp(s.ctx, phone, first.code).ok).toBe(false);
    }
    expect(verifyOtp(s.ctx, phone, second.code)).toEqual({ ok: true });
  });

  it("expires after 5 minutes", () => {
    const issued = issueOtp(s.ctx, phone);
    if (!issued.ok) throw new Error("not issued");
    s.clock.advance(OTP_TTL_MS);
    expect(verifyOtp(s.ctx, phone, issued.code)).toEqual({ ok: false, reason: "expired" });
  });

  it("a code works only once", () => {
    const issued = issueOtp(s.ctx, phone);
    if (!issued.ok) throw new Error("not issued");
    expect(verifyOtp(s.ctx, phone, issued.code)).toEqual({ ok: true });
    expect(verifyOtp(s.ctx, phone, issued.code)).toEqual({ ok: false, reason: "no_code" });
  });
});
