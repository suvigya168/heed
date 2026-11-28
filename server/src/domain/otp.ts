import crypto from "node:crypto";

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 30 * 1000;

/** 6 digits from the OS CSPRNG (crypto.randomInt is uniform, no modulo bias). */
export function generateCode(): string {
  return crypto.randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, "0");
}

export function newSalt(): string {
  return crypto.randomBytes(16).toString("base64url");
}

/** scrypt with a per-code salt. The plain code is never stored. */
export function hashCode(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 32, { N: 16384, r: 8, p: 1 }).toString("base64url");
}

export function codeMatches(code: string, salt: string, expectedHash: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const actual = Buffer.from(hashCode(code, salt), "base64url");
  const expected = Buffer.from(expectedHash, "base64url");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export interface OtpRow {
  id: string;
  phone: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  consumedAt: number | null;
  createdAt: number;
}

export type VerifyOutcome =
  | { ok: true }
  | { ok: false; reason: "no_code" | "expired" | "locked" }
  | { ok: false; reason: "invalid"; attemptsLeft: number };

/**
 * Pure decision for a verification attempt. The caller persists the result:
 * on "invalid" or "locked-by-this-try" it increments attempts; on ok it marks consumed.
 */
export function checkOtp(row: OtpRow | undefined, code: string, now: number): VerifyOutcome {
  if (!row || row.consumedAt !== null) return { ok: false, reason: "no_code" };
  if (now >= row.expiresAt) return { ok: false, reason: "expired" };
  if (row.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: "locked" };
  if (codeMatches(code, row.salt, row.codeHash)) return { ok: true };
  const attemptsLeft = OTP_MAX_ATTEMPTS - (row.attempts + 1);
  return attemptsLeft <= 0 ? { ok: false, reason: "locked" } : { ok: false, reason: "invalid", attemptsLeft };
}

/** Milliseconds until a new code may be requested (0 = allowed now). */
export function resendWaitMs(latest: OtpRow | undefined, now: number): number {
  if (!latest) return 0;
  return Math.max(0, latest.createdAt + OTP_RESEND_COOLDOWN_MS - now);
}
