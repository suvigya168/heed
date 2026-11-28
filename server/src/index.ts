import fs from "node:fs";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
fs.mkdirSync(config.dataDir, { recursive: true });

const app = createApp({ publicDir: config.publicDir });
const server = app.listen(config.port, () => {
  console.log(`[heed] listening on http://localhost:${config.port}`);
  console.log(`[heed] data dir: ${config.dataDir}`);
});

function shutdown(signal: string) {
  console.log(`[heed] ${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
