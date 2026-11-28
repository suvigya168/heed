import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { HttpError, parseBody, route } from "../lib/http.js";

const b64url = z.string().min(8).max(200).regex(/^[A-Za-z0-9_-]+=*$/, "must be base64url");
const subscribeBody = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith("https://"), "Push endpoints must be https"),
  keys: z.object({ p256dh: b64url, auth: b64url }),
});
const unsubscribeBody = z.object({ endpoint: z.string().max(1000) });

export function pushRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  /** The public VAPID key the browser needs to subscribe, or a clear "not available". */
  r.get("/vapid-key", (_req, res) => {
    if (!ctx.vapid) {
      res.status(503).json({ error: "push_unavailable", message: "Push is not available on this server." });
      return;
    }
    res.json({ publicKey: ctx.vapid.publicKey });
  });

  /**
   * Saves this browser's subscription for the signed-in user. Endpoints are
   * unique: if another account used this browser before, the subscription
   * moves to the current account (so pushes follow whoever is signed in).
   */
  r.post(
    "/subscribe",
    route((req, res) => {
      const body = parseBody(subscribeBody, req.body);
      const me = req.user!;
      ctx.db
        .prepare(
          `INSERT INTO push_subscriptions (id, userId, endpoint, keys, createdAt) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (endpoint) DO UPDATE SET userId = excluded.userId, keys = excluded.keys`,
        )
        .run(crypto.randomUUID(), me.id, body.endpoint, JSON.stringify(body.keys), ctx.now());
      const count = (ctx.db.prepare("SELECT COUNT(*) n FROM push_subscriptions WHERE userId = ?").get(me.id) as { n: number }).n;
      res.status(201).json({ ok: true, devices: count });
    }),
  );

  /** Removes this browser's subscription (only if it belongs to the caller). */
  r.delete(
    "/subscribe",
    route((req, res) => {
      const body = parseBody(unsubscribeBody, req.body);
      const removed = ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND userId = ?").run(body.endpoint, req.user!.id).changes;
      if (!removed) throw new HttpError(404, "not_found", "No such subscription for this account.");
      res.json({ ok: true });
    }),
  );

  /** How many devices this account has push turned on for (for Settings). */
  r.get("/status", (req, res) => {
    const count = (ctx.db.prepare("SELECT COUNT(*) n FROM push_subscriptions WHERE userId = ?").get(req.user!.id) as { n: number }).n;
    res.json({ available: !!ctx.vapid, devices: count });
  });

  return r;
}
