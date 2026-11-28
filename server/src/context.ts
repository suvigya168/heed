import fs from "node:fs";
import path from "node:path";
import type { Config } from "./config.js";
import { openDb, type DB } from "./db/db.js";
import { RateLimiter } from "./lib/rateLimit.js";
import { loadOrCreateSecrets, type Secrets } from "./lib/secrets.js";
import { createSmsAdapter, type SmsAdapter } from "./sms/adapter.js";

/** Everything a request handler needs, created once at boot (or per test). */
export interface AppContext {
  config: Config;
  db: DB;
  secrets: Secrets;
  sms: SmsAdapter;
  limiter: RateLimiter;
  now: () => number;
  dirs: { audio: string; photos: string };
}

export function createContext(
  config: Config,
  opts: { env?: NodeJS.ProcessEnv; now?: () => number; sms?: SmsAdapter } = {},
): AppContext {
  const now = opts.now ?? Date.now;
  const dirs = { audio: path.join(config.dataDir, "audio"), photos: path.join(config.dataDir, "photos") };
  fs.mkdirSync(dirs.audio, { recursive: true });
  fs.mkdirSync(dirs.photos, { recursive: true });
  return {
    config,
    db: openDb(path.join(config.dataDir, "heed.db")),
    secrets: loadOrCreateSecrets(config.dataDir),
    sms: opts.sms ?? createSmsAdapter(opts.env ?? process.env),
    limiter: new RateLimiter(now),
    now,
    dirs,
  };
}
