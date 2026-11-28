import fs from "node:fs";
import path from "node:path";
import { generateVAPIDKeys } from "web-push";
import { writeFileAtomic } from "../lib/secrets.js";

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** Placeholder contact for push services. Set VAPID_SUBJECT to a real mailto: or https: URL in production. */
export const DEFAULT_VAPID_SUBJECT = "mailto:heed-admin@example.com";

/**
 * Loads DATA_DIR/vapid.json, or creates it once. An existing file is used as
 * is and never regenerated: new keys would silently invalidate every push
 * subscription. A broken file is an error to fix by hand, not to overwrite.
 */
export function loadOrCreateVapid(dataDir: string, generate: () => VapidKeys = () => generateVAPIDKeys()): VapidKeys {
  const file = path.join(dataDir, "vapid.json");
  if (fs.existsSync(file)) {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<VapidKeys>;
    if (typeof parsed.publicKey !== "string" || typeof parsed.privateKey !== "string" || !parsed.publicKey || !parsed.privateKey) {
      throw new Error(`${file} is invalid (publicKey/privateKey missing). Refusing to replace it, because that would break every push subscription.`);
    }
    return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
  }
  const keys = generate();
  writeFileAtomic(file, JSON.stringify({ publicKey: keys.publicKey, privateKey: keys.privateKey, createdAt: new Date().toISOString() }, null, 2));
  return keys;
}

export function vapidSubject(env: NodeJS.ProcessEnv): string {
  const s = env.VAPID_SUBJECT?.trim();
  return s && /^(mailto:|https:\/\/)/.test(s) ? s : DEFAULT_VAPID_SUBJECT;
}
