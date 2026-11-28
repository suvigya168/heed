import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface Secrets {
  sessionSecret: string;
}

/**
 * Loads secrets from DATA_DIR/secrets.json, creating it once on first start.
 * An existing file is never overwritten, so sessions survive restarts.
 */
export function loadOrCreateSecrets(dataDir: string): Secrets {
  const file = path.join(dataDir, "secrets.json");
  if (fs.existsSync(file)) {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Secrets>;
    if (typeof parsed.sessionSecret !== "string" || parsed.sessionSecret.length < 32) {
      throw new Error(`${file} is invalid: sessionSecret missing. Refusing to replace it automatically.`);
    }
    return { sessionSecret: parsed.sessionSecret };
  }
  const secrets: Secrets = { sessionSecret: crypto.randomBytes(48).toString("base64url") };
  writeFileAtomic(file, JSON.stringify(secrets, null, 2));
  return secrets;
}

export function writeFileAtomic(file: string, contents: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, contents, { mode: 0o600 });
  fs.renameSync(tmp, file);
}
