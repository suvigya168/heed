import fs from "node:fs";
import path from "node:path";
import type { Config } from "./config.js";
import { openDb, type DB } from "./db/db.js";
import { RateLimiter } from "./lib/rateLimit.js";
import { loadOrCreateSecrets, type Secrets } from "./lib/secrets.js";
import { createSmsAdapter, type SmsAdapter } from "./sms/adapter.js";
import { SseHub } from "./sse/hub.js";

export interface Timing {
  /** Ring timeout, measured from the server's shownAt (SPEC: 45 s). */
  ringTimeoutMs: number;
  /** An accepted session with no progress for this long (beyond 2x the audio) is closed. */
  abandonedSessionMs: number;
}

export const DEFAULT_TIMING: Timing = { ringTimeoutMs: 45_000, abandonedSessionMs: 10 * 60_000 };

/** Everything a request handler needs, created once at boot (or per test). */
export interface AppContext {
  config: Config;
  db: DB;
  secrets: Secrets;
  sms: SmsAdapter;
  limiter: RateLimiter;
  hub: SseHub;
  timing: Timing;
  now: () => number;
  dirs: { audio: string; photos: string; tmp: string };
}

export function createContext(
  config: Config,
  opts: { env?: NodeJS.ProcessEnv; now?: () => number; sms?: SmsAdapter; timing?: Partial<Timing> } = {},
): AppContext {
  const now = opts.now ?? Date.now;
  const dirs = {
    audio: path.join(config.dataDir, "audio"),
    photos: path.join(config.dataDir, "photos"),
    tmp: path.join(config.dataDir, "tmp"),
  };
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });
  // Leftover partial uploads from a crash are never referenced; clear them on start.
  for (const f of fs.readdirSync(dirs.tmp)) fs.rmSync(path.join(dirs.tmp, f), { force: true });
  return {
    config,
    db: openDb(path.join(config.dataDir, "heed.db")),
    secrets: loadOrCreateSecrets(config.dataDir),
    sms: opts.sms ?? createSmsAdapter(opts.env ?? process.env),
    limiter: new RateLimiter(now),
    hub: new SseHub(),
    timing: { ...DEFAULT_TIMING, ...opts.timing },
    now,
    dirs,
  };
}
