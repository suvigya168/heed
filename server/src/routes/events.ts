import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import type { AppContext } from "../context.js";
import { incomingFor } from "../services/delivery.js";

const HEARTBEAT_MS = 25_000;

/**
 * GET /api/events: Server-Sent Events for the signed-in user. On every
 * (re)connect the client first receives "hello" with the current incoming
 * state, so a dropped connection never loses anything: the backend remains the
 * source of truth and the client re-reads it.
 */
export function eventRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use(requireAuth(ctx));

  r.get("/", (req, res) => {
    const userId = req.user!.id;
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.write("retry: 3000\n\n");

    const remove = ctx.hub.add(userId, res);
    res.write(`event: hello\ndata: ${JSON.stringify(incomingFor(ctx, userId))}\n\n`);

    const beat = setInterval(() => res.write(`: ping ${ctx.now()}\n\n`), HEARTBEAT_MS);
    beat.unref();
    req.on("close", () => {
      clearInterval(beat);
      remove();
    });
  });

  return r;
}
