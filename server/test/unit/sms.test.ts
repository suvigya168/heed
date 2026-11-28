import { describe, expect, it } from "vitest";
import { createSmsAdapter } from "../../src/sms/adapter.js";

describe("SMS adapter selection", () => {
  it("uses demo mode when nothing is set", async () => {
    const a = createSmsAdapter({});
    expect(a.mode).toBe("demo");
    // Demo mode never reports a message as sent.
    expect(await a.send("+919876543210", "123456")).toEqual({ status: "failed", reason: "demo_mode" });
  });

  it("treats empty strings as not set", () => {
    expect(createSmsAdapter({ SMS_PROVIDER: "", SMS_API_KEY: "  " }).mode).toBe("demo");
  });

  it.each([
    [{ SMS_PROVIDER: "msg91" }, "SMS_API_KEY not set"],
    [{ SMS_API_KEY: "abc" }, "SMS_PROVIDER is not set"],
    [{ SMS_PROVIDER: "msg91", SMS_API_KEY: "abc" }, "not implemented"],
  ])("is honestly 'not configured' for %j", async (env, text) => {
    const a = createSmsAdapter(env);
    expect(a.mode).toBe("not_configured");
    expect(a.status).toContain("SMS provider not configured");
    expect(a.status).toContain(text);
    expect(await a.send("+919876543210", "123456")).toEqual({
      status: "failed",
      reason: "SMS provider not configured",
    });
  });
});
