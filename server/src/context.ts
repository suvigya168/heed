import fs from "node:fs";
import path from "node:path";
import type { Config } from "./config.js";
import { openDb, type DB } from "./db/db.js";
import { RateLimiter } from "./lib/rateLimit.js";
import { loadOrCreateSecrets, type Secrets } from "./lib/secrets.js";
import { createSmsAdapter, type SmsAdapter } from "./sms/adapter.js";
import { SseHub } from "./sse/hub.js";
import { WebPushTransport, type PushTransport } from "./push/transport.js";
import { loadOrCreateVapid, vapidSubject, type VapidKeys } from "./push/vapid.js";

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
  /** null when push is unavailable on this server (VAPID keys could not be loaded). */
  vapid: VapidKeys | null;
  push: PushTransport | null;
  pushInflight: Set<Promise<unknown>>;
  now: () => number;
  dirs: { audio: string; photos: string; tmp: string };
}

export function createContext(
  config: Config,
  opts: { env?: NodeJS.ProcessEnv; now?: () => number; sms?: SmsAdapter; timing?: Partial<Timing>; push?: PushTransport | null } = {},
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
  const env = opts.env ?? process.env;
  let vapid: VapidKeys | null = null;
  try {
    vapid = loadOrCreateVapid(config.dataDir);
  } catch (err) {
    console.error("[heed] Web Push disabled:", (err as Error).message);
  }
  const push = opts.push !== undefined ? opts.push : vapid ? new WebPushTransport(vapid, vapidSubject(env)) : null;
  return {
    config,
    db: openDb(path.join(config.dataDir, "heed.db")),
    secrets: loadOrCreateSecrets(config.dataDir),
    sms: opts.sms ?? createSmsAdapter(env),
    limiter: new RateLimiter(now),
    hub: new SseHub(),
    timing: { ...DEFAULT_TIMING, ...opts.timing },
    vapid,
    push,
    pushInflight: new Set(),
    now,
    dirs,
  };
}
