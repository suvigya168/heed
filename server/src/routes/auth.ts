import { Router } from "express";
import { z } from "zod";
import { endSession, resolveSession, startSession } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { OTP_MAX_ATTEMPTS } from "../domain/otp.js";
import { normalisePhone } from "../domain/phone.js";
import { HttpError, parseBody, route } from "../lib/http.js";
import { createUser, getUserByPhone, toSelfView } from "../repos/users.js";
import { discardOtp, issueOtp, verifyOtp } from "../services/otpService.js";

const MIN = 60 * 1000;
const LIMITS = {
  requestPerPhone: { limit: 5, windowMs: 15 * MIN },
  requestPerIp: { limit: 20, windowMs: 15 * MIN },
  verifyPerIp: { limit: 30, windowMs: 15 * MIN },
};

const phoneBody = z.object({ phone: z.string().max(32) });
const verifyBody = z.object({ phone: z.string().max(32), code: z.string().trim().regex(/^\d{6}$/, "must be 6 digits") });

function requirePhone(input: string): string {
  const phone = normalisePhone(input);
  if (!phone) throw new HttpError(400, "invalid_phone", "Enter a valid mobile number.");
  return phone;
}

function limit(ctx: AppContext, key: string, cfg: { limit: number; windowMs: number }) {
  const waitMs = ctx.limiter.hit(key, cfg.limit, cfg.windowMs);
  if (waitMs > 0) {
    throw new HttpError(429, "rate_limited", "Too many requests. Please wait and try again.", {
      retryAfterSec: Math.ceil(waitMs / 1000),
    });
  }
}

export function authRoutes(ctx: AppContext): Router {
  const r = Router();

  /** Tells the UI which SMS mode is active so it never implies an SMS was sent. */
  r.get("/config", (_req, res) => {
    res.json({ smsMode: ctx.sms.mode, smsStatus: ctx.sms.status, demoCodeOnScreen: ctx.sms.mode === "demo" && ctx.sms.codeOnScreen === true });
  });

  r.post(
    "/request-otp",
    route(async (req, res) => {
      const body = parseBody(phoneBody, req.body);
      const phone = requirePhone(body.phone);
      if (ctx.sms.mode === "not_configured") {
        throw new HttpError(503, "sms_not_configured", "SMS provider not configured. No code was sent.", {
          detail: ctx.sms.status,
        });
      }
      limit(ctx, `otp:ip:${req.ip}`, LIMITS.requestPerIp);
      limit(ctx, `otp:phone:${phone}`, LIMITS.requestPerPhone);

      const issued = issueOtp(ctx, phone);
      if (!issued.ok) {
        throw new HttpError(429, "cooldown", "Please wait before requesting another code.", {
          retryAfterSec: Math.ceil(issued.retryAfterMs / 1000),
        });
      }
      const sent = await ctx.sms.send(phone, issued.code);
      const base = { phone, expiresAt: issued.expiresAt, resendAt: issued.resendAt, serverNow: ctx.now() };

      if (ctx.sms.mode === "demo") {
        // Demo mode only: the code is returned because no SMS exists to carry it, except in
        // production, where it stays in the server log and never reaches the client.
        if (ctx.sms.codeOnScreen) return res.json({ ...base, delivery: "demo", demoCode: issued.code, message: "DEMO MODE: no SMS was sent" });
        return res.json({ ...base, delivery: "demo", message: "DEMO MODE: no SMS was sent. The code is in the server log." });
      }
      if (sent.status === "sent") {
        return res.json({ ...base, delivery: "sms", message: "Code sent by SMS." });
      }
      discardOtp(ctx, phone);
      throw new HttpError(502, "sms_failed", `The SMS could not be sent: ${sent.reason}. No code was sent.`);
    }),
  );

  r.post(
    "/verify-otp",
    route((req, res) => {
      limit(ctx, `verify:ip:${req.ip}`, LIMITS.verifyPerIp);
      const body = parseBody(verifyBody, req.body);
      const phone = requirePhone(body.phone);
      const outcome = verifyOtp(ctx, phone, body.code);
      if (!outcome.ok) {
        switch (outcome.reason) {
          case "invalid":
            throw new HttpError(400, "otp_invalid", `That code is not right. ${outcome.attemptsLeft} tries left.`, {
              attemptsLeft: outcome.attemptsLeft,
            });
          case "locked":
            throw new HttpError(400, "otp_locked", `Too many wrong tries (${OTP_MAX_ATTEMPTS}). Request a new code.`);
          case "expired":
            throw new HttpError(400, "otp_expired", "This code has expired. Request a new code.");
          default:
            throw new HttpError(400, "otp_missing", "No active code for this number. Request a new code.");
        }
      }

      const authMode = ctx.sms.mode === "live" ? "verified" : "demo";
      const user = getUserByPhone(ctx.db, phone) ?? createUser(ctx.db, phone, authMode, ctx.now());

      // Replace any session this browser already had.
      if (resolveSession(ctx, req)) endSession(ctx, req, res);
      startSession(ctx, req, res, user.id);
      res.json({ user: toSelfView(user), needsProfile: !user.displayName });
    }),
  );

  /** Works without a valid session too, so a stale cookie can always be cleared. */
  r.post("/logout", (req, res) => {
    endSession(ctx, req, res);
    res.json({ ok: true });
  });

  return r;
}
