import fs from "node:fs";
import path from "node:path";
import express, { type ErrorRequestHandler, type Express } from "express";
import type { AppContext } from "./context.js";
import { HttpError } from "./lib/http.js";
import { attemptRoutes, incomingRoutes } from "./routes/attempts.js";
import { authRoutes } from "./routes/auth.js";
import { eventRoutes } from "./routes/events.js";
import { contactRoutes, userRoutes } from "./routes/contacts.js";
import { meRoutes } from "./routes/me.js";
import { pushRoutes } from "./routes/push.js";
import { reminderRoutes } from "./routes/reminders.js";

export function createApp(ctx: AppContext): Express {
  const publicDir = ctx.config.publicDir;
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.use("/api/auth", authRoutes(ctx));
  app.use("/api/me", meRoutes(ctx));
  app.use("/api/contacts", contactRoutes(ctx));
  app.use("/api/users", userRoutes(ctx));
  app.use("/api/reminders", reminderRoutes(ctx));
  app.use("/api/attempts", attemptRoutes(ctx));
  app.use("/api/incoming", incomingRoutes(ctx));
  app.use("/api/events", eventRoutes(ctx));
  app.use("/api/push", pushRoutes(ctx));

  // Unknown API routes get a JSON 404, never the web app's HTML.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  // Built web app. Hashed assets can be cached; index.html and sw.js must not be.
  const indexHtml = path.join(publicDir, "index.html");
  app.use(
    express.static(publicDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );

  // Single-page app: every other GET returns index.html so client routes work on refresh.
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (!fs.existsSync(indexHtml)) {
      res
        .status(503)
        .type("text/plain")
        .send("Heed web app is not built. Run `npm run build` in web/ or use `docker compose up --build`.");
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexHtml);
  });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof HttpError) {
      if (typeof err.extra.retryAfterSec === "number") res.setHeader("Retry-After", String(err.extra.retryAfterSec));
      res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
      return;
    }
    // Malformed JSON and oversized bodies arrive from express.json() with a 4xx status.
    const status = typeof err?.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({
      error: status === 500 ? "server_error" : "bad_request",
      message: status === 500 ? "Something went wrong." : "Invalid request.",
    });
  };
  app.use(onError);

  return app;
}
