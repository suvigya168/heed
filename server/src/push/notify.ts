import type { AppContext } from "../context.js";
import type { ReminderRow } from "../repos/reminders.js";
import { broadcastReminder } from "../services/delivery.js";
import type { PushTarget } from "./transport.js";

export type PushStatus = "sent" | "unsupported" | "failed" | "none";

interface SubRow {
  id: string;
  endpoint: string;
  keys: string;
}

/**
 * Sends the "reminder is due" push to every subscription of the recipient
 * (never anyone else), then records what actually happened on the attempt:
 *  - none:        the recipient has no push subscription (never enabled, denied, or unsupported browser)
 *  - sent:        a push service accepted it for at least one device. Accepted is not shown,
 *                 and it is never "Delivered": that comes only from the incoming screen's /shown.
 *  - failed:      every push request failed (the reason is kept in pushDetail)
 *  - unsupported: push is not available on this server (no VAPID keys)
 * Subscriptions the push service reports as gone (404/410) are deleted.
 */
export async function pushDue(ctx: AppContext, reminderId: string, attemptId: string): Promise<PushStatus> {
  const r = ctx.db.prepare("SELECT * FROM reminders WHERE id = ?").get(reminderId) as ReminderRow | undefined;
  if (!r) return "none";

  let status: PushStatus;
  let detail: string;
  if (!ctx.push) {
    status = "unsupported";
    detail = "Push is not available on this server.";
  } else {
    const subs = ctx.db.prepare("SELECT id, endpoint, keys FROM push_subscriptions WHERE userId = ?").all(r.recipientId) as SubRow[];
    if (subs.length === 0) {
      status = "none";
      detail = "The recipient has not turned on notifications.";
    } else {
      const sender = ctx.db.prepare("SELECT displayName FROM users WHERE id = ?").get(r.senderId) as { displayName: string | null } | undefined;
      const payload = JSON.stringify({
        type: "reminder.due",
        reminderId,
        attemptId,
        title: r.title,
        senderName: sender?.displayName ?? null, // the service worker shows "someone" in the recipient's language
        url: `/incoming/${reminderId}/${attemptId}`,
      });
      const results = await Promise.all(
        subs.map(async (s) => {
          let keys: PushTarget["keys"];
          try {
            keys = JSON.parse(s.keys);
          } catch {
            return { ok: false as const, statusCode: null, reason: "stored keys unreadable" };
          }
          return ctx.push!.send({ endpoint: s.endpoint, keys }, payload);
        }),
      );
      let accepted = 0;
      const reasons: string[] = [];
      results.forEach((res, i) => {
        if (res.ok) {
          accepted++;
          return;
        }
        reasons.push(res.statusCode ? `${res.statusCode}` : res.reason);
        if (res.statusCode === 404 || res.statusCode === 410) {
          ctx.db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(subs[i].id); // expired or unsubscribed
        }
      });
      status = accepted > 0 ? "sent" : "failed";
      detail =
        accepted > 0
          ? `Push service accepted it for ${accepted} of ${subs.length} device${subs.length === 1 ? "" : "s"}. This does not confirm it was shown.`
          : `All ${subs.length} push request${subs.length === 1 ? "" : "s"} failed (${reasons.join(", ")}).`;
    }
  }

  ctx.db.prepare("UPDATE delivery_attempts SET pushStatus = ?, pushDetail = ? WHERE id = ?").run(status, detail, attemptId);
  broadcastReminder(ctx, reminderId);
  return status;
}

/** Fire-and-forget with tracking, so the scheduler never waits on the network but tests can. */
export function queuePush(ctx: AppContext, reminderId: string, attemptId: string): void {
  const p = pushDue(ctx, reminderId, attemptId)
    .catch((err) => {
      console.error(`[heed] push for ${reminderId} failed:`, err);
      try {
        ctx.db
          .prepare("UPDATE delivery_attempts SET pushStatus = 'failed', pushDetail = ? WHERE id = ?")
          .run(`Push could not be sent: ${String((err as Error)?.message ?? err).slice(0, 150)}`, attemptId);
      } catch {
        /* database closed during shutdown */
      }
      return "failed" as const;
    })
    .finally(() => ctx.pushInflight.delete(p));
  ctx.pushInflight.add(p);
}

/** Resolves when every queued push has finished (used by tests and shutdown). */
export async function pushesSettled(ctx: AppContext): Promise<void> {
  while (ctx.pushInflight.size) await Promise.allSettled([...ctx.pushInflight]);
}
