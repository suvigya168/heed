import crypto from "node:crypto";
import type { AppContext } from "../context.js";
import {
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  checkOtp,
  generateCode,
  hashCode,
  newSalt,
  resendWaitMs,
  type OtpRow,
  type VerifyOutcome,
} from "../domain/otp.js";

function latestOtp(ctx: AppContext, phone: string): OtpRow | undefined {
  return ctx.db.prepare("SELECT * FROM otps WHERE phone = ? ORDER BY createdAt DESC, rowid DESC LIMIT 1").get(phone) as
    | OtpRow
    | undefined;
}

export type IssueResult =
  | { ok: true; code: string; expiresAt: number; resendAt: number }
  | { ok: false; reason: "cooldown"; retryAfterMs: number };

/**
 * Creates a fresh code for a phone, invalidating earlier ones.
 * Returns the plain code to the caller only so the SMS adapter can use it;
 * only its salted hash is stored.
 */
export function issueOtp(ctx: AppContext, phone: string): IssueResult {
  const now = ctx.now();
  return ctx.db.transaction((): IssueResult => {
    const wait = resendWaitMs(latestOtp(ctx, phone), now);
    if (wait > 0) return { ok: false, reason: "cooldown", retryAfterMs: wait };
    ctx.db.prepare("DELETE FROM otps WHERE phone = ?").run(phone);
    const code = generateCode();
    const salt = newSalt();
    const expiresAt = now + OTP_TTL_MS;
    ctx.db
      .prepare(
        "INSERT INTO otps (id, phone, codeHash, salt, expiresAt, attempts, consumedAt, createdAt) VALUES (?, ?, ?, ?, ?, 0, NULL, ?)",
      )
      .run(crypto.randomUUID(), phone, hashCode(code, salt), salt, expiresAt, now);
    return { ok: true, code, expiresAt, resendAt: now + OTP_RESEND_COOLDOWN_MS };
  })();
}

/** Removes a code that could not be delivered, so it can never be used. */
export function discardOtp(ctx: AppContext, phone: string): void {
  ctx.db.prepare("DELETE FROM otps WHERE phone = ?").run(phone);
}

export function verifyOtp(ctx: AppContext, phone: string, code: string): VerifyOutcome {
  const now = ctx.now();
  return ctx.db.transaction((): VerifyOutcome => {
    const row = latestOtp(ctx, phone);
    const outcome = checkOtp(row, code, now);
    if (!row) return outcome;
    if (outcome.ok) {
      ctx.db.prepare("UPDATE otps SET consumedAt = ? WHERE id = ?").run(now, row.id);
    } else if (outcome.reason === "invalid" || (outcome.reason === "locked" && row.attempts < 5)) {
      ctx.db.prepare("UPDATE otps SET attempts = attempts + 1 WHERE id = ?").run(row.id);
    }
    return outcome;
  })();
}
