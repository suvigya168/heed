import { sendNotification } from "web-push";
import type { VapidKeys } from "./vapid.js";

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** What the push service said. "accepted" means it queued the message; it does NOT mean the device showed it. */
export type PushOutcome = { ok: true; statusCode: number } | { ok: false; statusCode: number | null; reason: string };

export interface PushTransport {
  send(target: PushTarget, payload: string): Promise<PushOutcome>;
}

/** Real Web Push via the web-push library (VAPID, aes128gcm encryption). */
export class WebPushTransport implements PushTransport {
  constructor(
    private keys: VapidKeys,
    private subject: string,
  ) {}

  async send(target: PushTarget, payload: string): Promise<PushOutcome> {
    try {
      const res = await sendNotification(target, payload, {
        vapidDetails: { subject: this.subject, publicKey: this.keys.publicKey, privateKey: this.keys.privateKey },
        TTL: 60 * 60,
        urgency: "high",
        timeout: 10_000,
      });
      return { ok: true, statusCode: res.statusCode };
    } catch (err) {
      const e = err as { statusCode?: number; body?: string; message?: string };
      const reason = (e.body || e.message || "push request failed").toString().slice(0, 200);
      return { ok: false, statusCode: typeof e.statusCode === "number" ? e.statusCode : null, reason };
    }
  }
}
