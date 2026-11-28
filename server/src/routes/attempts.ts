import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import type { EventType } from "../domain/transitions.js";
import { HttpError, route } from "../lib/http.js";
import { getReminderFor, toReminderView } from "../repos/reminders.js";
import { applyEvent, incomingFor } from "../services/delivery.js";

const ACTIONS: Record<string, EventType> = {
  shown: "shown",
  accept: "accept",
  dismiss: "dismiss",
  "playback-complete": "playback_complete",
  interrupt: "interrupt",
  heeded: "heeded",
};

/** Recipient actions on a delivery attempt. Anyone but the recipient gets 404. */
export function attemptRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  r.post(
    "/:id/:action",
    route((req, res) => {
      const event = ACTIONS[String(req.params.action)];
      if (!event) throw new HttpError(404, "not_found", "Unknown action.");
      const me = req.user!;
      const owned = ctx.db
        .prepare(
          `SELECT a.id, a.reminderId FROM delivery_attempts a JOIN reminders r ON r.id = a.reminderId
            WHERE a.id = ? AND r.recipientId = ? AND r.scheduledAt <= ?`,
        )
        .get(String(req.params.id), me.id, ctx.now()) as { id: string; reminderId: string } | undefined;
      if (!owned) throw new HttpError(404, "not_found", "Attempt not found.");

      const { changed } = applyEvent(ctx, owned.id, event);
      const row = getReminderFor(ctx.db, me.id, owned.reminderId, ctx.now())!;
      res.json({ changed, reminder: toReminderView(ctx.db, me.id, row, true), serverNow: ctx.now() });
    }),
  );

  return r;
}

/** The recipient's current incoming session or the head of their queue. */
export function incomingRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));
  r.get("/", (req, res) => {
    res.json(incomingFor(ctx, req.user!.id));
  });
  return r;
}
