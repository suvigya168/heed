import { Router } from "express";
import { z } from "zod";
import { SESSION_COOKIE, requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { HttpError, parseBody, route } from "../lib/http.js";
import { LANGUAGES, THEMES, getUser, setLanguage, ringtoneSchema, setDisplayName, setRingtone, setTheme, toSelfView } from "../repos/users.js";
import { deleteAccount } from "../services/accounts.js";

const profileBody = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(50, "Name is too long")
      .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), "Name has invalid characters")
      .optional(),
    ringtone: ringtoneSchema.optional(),
    theme: z.enum(THEMES).optional(),
    language: z.enum(LANGUAGES).optional(),
  })
  .strict();

const deleteBody = z.object({ confirm: z.literal(true) });

export function meRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  r.get("/", (req, res) => {
    const user = req.user!;
    res.json({ user: toSelfView(user), needsProfile: !user.displayName, smsMode: ctx.sms.mode, serverNow: ctx.now() });
  });

  /** Edit profile name and/or ringtone settings (stored on the account, so they follow the user). */
  r.patch(
    "/",
    route((req, res) => {
      const body = parseBody(profileBody, req.body);
      if (body.displayName === undefined && body.ringtone === undefined && body.theme === undefined && body.language === undefined) {
        throw new HttpError(400, "invalid_input", "Nothing to update.");
      }
      const me = req.user!;
      if (body.displayName !== undefined) setDisplayName(ctx.db, me.id, body.displayName);
      if (body.ringtone !== undefined) setRingtone(ctx.db, me.id, body.ringtone);
      if (body.theme !== undefined) setTheme(ctx.db, me.id, body.theme);
      if (body.language !== undefined) setLanguage(ctx.db, me.id, body.language);
      const user = getUser(ctx.db, me.id)!;
      res.json({ user: toSelfView(user), needsProfile: !user.displayName });
    }),
  );

  r.delete(
    "/",
    route((req, res) => {
      parseBody(deleteBody, req.body);
      const result = deleteAccount(ctx, req.user!.id);
      res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "lax", secure: req.secure, path: "/" });
      res.json({ ok: true, deletedReminders: result.reminders });
    }),
  );

  return r;
}
