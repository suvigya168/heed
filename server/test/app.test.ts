import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const publicDir = fs.mkdtempSync(path.join(os.tmpdir(), "heed-public-"));
fs.writeFileSync(path.join(publicDir, "index.html"), "<!doctype html><title>Heed</title>");
const app = createApp({ publicDir });

afterAll(() => fs.rmSync(publicDir, { recursive: true, force: true }));

describe("app shell", () => {
  it("reports health", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it("serves the web app for client-side routes", async () => {
    const res = await request(app).get("/home");
    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>Heed</title>");
  });

  it("explains itself when the web app is not built", async () => {
    const bare = createApp({ publicDir: path.join(publicDir, "missing") });
    const res = await request(bare).get("/");
    expect(res.status).toBe(503);
  });
});

describe("config", () => {
  it("starts with no env vars at all", () => {
    const c = loadConfig({});
    expect(c.port).toBe(8080);
    expect(path.isAbsolute(c.dataDir)).toBe(true);
  });

  it("ignores an invalid PORT", () => {
    expect(loadConfig({ PORT: "abc" }).port).toBe(8080);
  });
});
