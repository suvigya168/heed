import fs from "node:fs";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createContext } from "./context.js";
import { Scheduler } from "./scheduler/scheduler.js";

const config = loadConfig();
fs.mkdirSync(config.dataDir, { recursive: true });

const ctx = createContext(config);
const app = createApp(ctx);
const scheduler = new Scheduler(ctx);

const server = app.listen(config.port, () => {
  console.log(`[heed] listening on http://localhost:${config.port}`);
  console.log(`[heed] data dir: ${config.dataDir}`);
  console.log(`[heed] SMS: ${ctx.sms.status}`);
  console.log(ctx.vapid ? `[heed] Web Push: on (VAPID public key ${ctx.vapid.publicKey.slice(0, 12)}…, from DATA_DIR/vapid.json)` : "[heed] Web Push: unavailable");
  // First tick runs now, so anything that fell due while the server was down is delivered.
  scheduler.start();
  console.log("[heed] scheduler running (every 1 s)");
});

function shutdown(signal: string) {
  console.log(`[heed] ${signal} received, shutting down`);
  scheduler.stop();
  ctx.hub.closeAll();
  server.close(() => {
    ctx.db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
