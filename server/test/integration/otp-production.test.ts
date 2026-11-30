import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { demoCodeOnScreen } from "../../src/sms/adapter.js";
import { makeServer, type TestServer } from "../helpers.js";

const PHONE = "+919876500077";
let s: TestServer | undefined;
afterEach(() => {
  s?.close();
  s = undefined;
  vi.restoreAllMocks();
});

/** Requests a code and returns the response plus the code the server printed to its log. */
async function requestOtp(server: TestServer) {
  const logs: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void logs.push(args.join(" ")));
  const res = await request(server.app).post("/api/auth/request-otp").send({ phone: PHONE });
  const logged = logs.map((l) => /DEMO OTP for .*: (\d{6}) /.exec(l)?.[1]).find(Boolean);
  return { res, logged };
}

describe("demo OTP in production (NODE_ENV=production)", () => {
  it("request-otp does not return the code anywhere in the response", async () => {
    s = makeServer({ env: { NODE_ENV: "production" } });
    const { res, logged } = await requestOtp(s);
    expect(res.status).toBe(200);
    expect(res.body.delivery).toBe("demo");
    expect(res.body).not.toHaveProperty("demoCode");
    expect(logged).toMatch(/^\d{6}$/); // the code exists, in the server log only
    expect(JSON.stringify(res.body)).not.toContain(logged);
    expect(JSON.stringify(res.headers)).not.toContain(logged);
    expect(res.body.message).toBe("DEMO MODE: no SMS was sent. The code is in the server log.");
  });

  it("tells the client not to show a code, and never claims one is on screen", async () => {
    s = makeServer({ env: { NODE_ENV: "production" } });
    const cfg = await request(s.app).get("/api/auth/config");
    expect(cfg.body).toMatchObject({ smsMode: "demo", demoCodeOnScreen: false });
    expect(cfg.body.smsStatus).not.toContain("shown on screen");
  });

  it("the code from the server log still signs in, so an operator can use the demo", async () => {
    s = makeServer({ env: { NODE_ENV: "production" } });
    const { logged } = await requestOtp(s);
    const ver = await request(s.app).post("/api/auth/verify-otp").send({ phone: PHONE, code: logged });
    expect(ver.status).toBe(200);
  });

  it("DEMO_OTP_ON_SCREEN=true opts back in (the local docker-compose.yml sets it)", async () => {
    s = makeServer({ env: { NODE_ENV: "production", DEMO_OTP_ON_SCREEN: "true" } });
    const { res, logged } = await requestOtp(s);
    expect(res.body.demoCode).toBe(logged);
    expect((await request(s.app).get("/api/auth/config")).body.demoCodeOnScreen).toBe(true);
  });

  it("outside production the code is returned for the screen, as before", async () => {
    s = makeServer({ env: { NODE_ENV: "development" } });
    const { res, logged } = await requestOtp(s);
    expect(res.body.demoCode).toBe(logged);
  });

  it("only an exact opt-in counts", () => {
    expect(demoCodeOnScreen({ NODE_ENV: "production" })).toBe(false);
    expect(demoCodeOnScreen({ NODE_ENV: "production", DEMO_OTP_ON_SCREEN: "1" })).toBe(false);
    expect(demoCodeOnScreen({ NODE_ENV: "production", DEMO_OTP_ON_SCREEN: "true" })).toBe(true);
    expect(demoCodeOnScreen({})).toBe(true);
  });
});
