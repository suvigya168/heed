import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { makeServer, tempDir } from "./helpers.js";

const publicDir = tempDir("heed-public-");
fs.writeFileSync(path.join(publicDir, "index.html"), "<!doctype html><title>Heed</title>");
const server = makeServer({ publicDir });

afterAll(() => {
  server.close();
  fs.rmSync(publicDir, { recursive: true, force: true });
});

describe("app shell", () => {
  it("reports health", async () => {
    const res = await request(server.app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("returns JSON 404 for unknown API routes", async () => {
    const res = await request(server.app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it("serves the web app for client-side routes", async () => {
    const res = await request(server.app).get("/home");
    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>Heed</title>");
  });

  it("explains itself when the web app is not built", async () => {
    const bare = makeServer();
    const res = await request(bare.app).get("/");
    expect(res.status).toBe(503);
    bare.close();
  });

  it("rejects malformed JSON with a 400, not a crash", async () => {
    const res = await request(server.app)
      .post("/api/auth/request-otp")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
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
