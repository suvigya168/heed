import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createContext, type AppContext, type Timing } from "../src/context.js";
import type { PushTransport } from "../src/push/transport.js";

export interface TestServer {
  ctx: AppContext;
  app: ReturnType<typeof createApp>;
  clock: { t: number; advance(ms: number): void };
  dataDir: string;
  close(): void;
}

export function tempDir(prefix = "heed-test-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** A fresh server on its own DATA_DIR with a controllable clock. */
export function makeServer(
  opts: { dataDir?: string; env?: NodeJS.ProcessEnv; publicDir?: string; timing?: Partial<Timing>; push?: PushTransport | null } = {},
): TestServer {
  const dataDir = opts.dataDir ?? tempDir();
  const clock = {
    t: Date.UTC(2026, 10, 28, 12, 0, 0),
    advance(ms: number) {
      this.t += ms;
    },
  };
  const ctx = createContext(
    { port: 0, dataDir, publicDir: opts.publicDir ?? path.join(dataDir, "no-web") },
    { env: opts.env ?? {}, now: () => clock.t, timing: opts.timing, push: opts.push },
  );
  return { ctx, app: createApp(ctx), clock, dataDir, close: () => ctx.db.close() };
}

/** Signs up through the real HTTP API in demo mode. Returns the session cookie. */
export async function signUp(server: TestServer, phone: string, name?: string): Promise<string> {
  const req = await request(server.app).post("/api/auth/request-otp").send({ phone });
  if (req.status !== 200) throw new Error(`request-otp ${req.status}: ${JSON.stringify(req.body)}`);
  const ver = await request(server.app).post("/api/auth/verify-otp").send({ phone, code: req.body.demoCode });
  if (ver.status !== 200) throw new Error(`verify-otp ${ver.status}: ${JSON.stringify(ver.body)}`);
  const cookie = sessionCookie(ver.headers["set-cookie"]);
  if (name) {
    const p = await request(server.app).patch("/api/me").set("Cookie", cookie).send({ displayName: name });
    if (p.status !== 200) throw new Error(`patch me ${p.status}`);
  }
  // Move past the resend cooldown so later requests in a test are not blocked by it.
  server.clock.advance(31_000);
  return cookie;
}

export function sessionCookie(setCookie: string | string[] | undefined): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = list.find((c) => c.startsWith("heed_session=") && !c.startsWith("heed_session=;"));
  if (!found) throw new Error("no session cookie set");
  return found.split(";")[0];
}
