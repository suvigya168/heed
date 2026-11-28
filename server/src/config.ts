import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export interface Config {
  port: number;
  dataDir: string;
  publicDir: string;
}

/**
 * Every setting has a working default, so the server starts with no env vars
 * and no .env file. Docker sets DATA_DIR=/data and PUBLIC_DIR=/app/public.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number.parseInt(env.PORT ?? "", 10);
  return {
    port: Number.isInteger(port) && port > 0 ? port : 8080,
    dataDir: path.resolve(env.DATA_DIR || path.join(here, "..", "data")),
    publicDir: path.resolve(env.PUBLIC_DIR || path.join(here, "..", "..", "web", "dist")),
  };
}
