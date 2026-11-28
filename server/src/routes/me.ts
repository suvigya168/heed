import { Router } from "express";
import { z } from "zod";
import { SESSION_COOKIE, requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { parseBody, route } from "../lib/http.js";
import { getUser, setDisplayName, toSelfView } from "../repos/users.js";
import { deleteAccount } from "../services/accounts.js";

const profileBody = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(50, "Name is too long")
    .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), "Name has invalid characters"),
});

const deleteBody = z.object({ confirm: z.literal(true) });

export function meRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  r.get("/", (req, res) => {
    const user = req.user!;
    res.json({ user: toSelfView(user), needsProfile: !user.displayName, smsMode: ctx.sms.mode, serverNow: ctx.now() });
  });

  r.patch(
    "/",
    route((req, res) => {
      const body = parseBody(profileBody, req.body);
      setDisplayName(ctx.db, req.user!.id, body.displayName);
      const user = getUser(ctx.db, req.user!.id)!;
      res.json({ user: toSelfView(user), needsProfile: false });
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
