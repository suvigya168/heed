import { maskPhone } from "../domain/phone.js";

export type SendResult = { status: "sent" } | { status: "failed"; reason: string };

/**
 * demo:           no provider configured. Nothing is sent; the API returns the code
 *                 and the UI says "DEMO MODE: no SMS was sent".
 * not_configured: SMS_PROVIDER / SMS_API_KEY are set, but no working provider exists
 *                 for them. Sign-in is refused honestly instead of pretending.
 * live:           a real provider (none implemented yet).
 */
export type SmsMode = "demo" | "not_configured" | "live";

export interface SmsAdapter {
  readonly mode: SmsMode;
  /** Human-readable status for the UI and logs. */
  readonly status: string;
  send(phone: string, code: string): Promise<SendResult>;
}

export class DemoSmsAdapter implements SmsAdapter {
  readonly mode = "demo" as const;
  readonly status = "Demo mode: SMS key not set. No SMS is sent; the code is shown on screen.";
  async send(phone: string, code: string): Promise<SendResult> {
    console.log(`[heed] DEMO OTP for ${maskPhone(phone)}: ${code} (no SMS was sent)`);
    // Nothing was delivered, so this is never reported as "sent".
    return { status: "failed", reason: "demo_mode" };
  }
}

export class UnconfiguredSmsAdapter implements SmsAdapter {
  readonly mode = "not_configured" as const;
  constructor(readonly status: string) {}
  async send(): Promise<SendResult> {
    return { status: "failed", reason: "SMS provider not configured" };
  }
}

/** No real provider ships yet; any SMS settings lead to an honest "not configured". */
export function createSmsAdapter(env: NodeJS.ProcessEnv): SmsAdapter {
  const provider = env.SMS_PROVIDER?.trim();
  const key = env.SMS_API_KEY?.trim();
  if (!provider && !key) return new DemoSmsAdapter();
  if (!provider) return new UnconfiguredSmsAdapter("SMS provider not configured: SMS_PROVIDER is not set.");
  if (!key) return new UnconfiguredSmsAdapter(`SMS provider not configured: SMS_API_KEY not set for "${provider}".`);
  return new UnconfiguredSmsAdapter(`SMS provider not configured: "${provider}" is not implemented in this build.`);
}
