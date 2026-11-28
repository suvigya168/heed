import fs from "node:fs";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createContext } from "./context.js";

const config = loadConfig();
fs.mkdirSync(config.dataDir, { recursive: true });

const ctx = createContext(config);
const app = createApp(ctx);
const server = app.listen(config.port, () => {
  console.log(`[heed] listening on http://localhost:${config.port}`);
  console.log(`[heed] data dir: ${config.dataDir}`);
  console.log(`[heed] SMS: ${ctx.sms.status}`);
});

function shutdown(signal: string) {
  console.log(`[heed] ${signal} received, shutting down`);
  server.close(() => {
    ctx.db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
