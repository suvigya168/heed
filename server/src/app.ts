import fs from "node:fs";
import path from "node:path";
import express, { type ErrorRequestHandler, type Express } from "express";

export interface AppOptions {
  publicDir: string;
}

export function createApp(opts: AppOptions): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback");
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  // Unknown API routes get a JSON 404, never the web app's HTML.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  // Built web app. Hashed assets can be cached; index.html and sw.js must not be.
  const indexHtml = path.join(opts.publicDir, "index.html");
  app.use(
    express.static(opts.publicDir, {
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
    console.error(err);
    if (res.headersSent) return;
    const status = typeof err?.status === "number" ? err.status : 500;
    res.status(status).json({ error: status === 500 ? "server_error" : "bad_request" });
  };
  app.use(onError);

  return app;
}
