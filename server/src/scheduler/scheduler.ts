import type { AppContext } from "../context.js";
import { queuePush } from "../push/notify.js";
import { applyEvent, broadcastReminder } from "../services/delivery.js";

/**
 * Persistent delivery loop. Everything it needs is in SQLite, so it works with
 * every browser closed and picks up overdue reminders after a restart.
 *
 * Each tick:
 * 1. Due reminders: fill in attempt 1's notifiedAt and tell the recipient.
 * 2. Rings shown 45 s ago (server shownAt) with no Accept become Missed.
 * 3. Abandoned playback (accepted, then nothing for a long time) is closed:
 *    Interrupted if never finished, otherwise it stays Played.
 */
export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private ctx: AppContext) {}

  start(intervalMs = 1000): void {
    this.tick();
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  tick(): { delivered: number; missed: number; interrupted: number } {
    if (this.running) return { delivered: 0, missed: 0, interrupted: 0 };
    this.running = true;
    try {
      return { delivered: this.deliverDue(), missed: this.expireRings(), interrupted: this.closeAbandoned() };
    } finally {
      this.running = false;
    }
  }

  private deliverDue(): number {
    const { db } = this.ctx;
    const now = this.ctx.now();
    const due = db
      .prepare(
        `SELECT r.id AS reminderId, a.id AS attemptId
           FROM reminders r JOIN delivery_attempts a ON a.reminderId = r.id AND a.attemptNo = 1
          WHERE r.status = 'Scheduled' AND r.scheduledAt <= ? AND a.notifiedAt IS NULL AND a.closedAt IS NULL
          ORDER BY r.scheduledAt, r.createdAt
          LIMIT 200`,
      )
      .all(now) as { reminderId: string; attemptId: string }[];
    let n = 0;
    for (const d of due) {
      try {
        // notifiedAt = the moment Heed started notifying (SSE now, push right after).
        // pushStatus is filled in honestly once the push services answer.
        const changed = db
          .prepare("UPDATE delivery_attempts SET notifiedAt = ?, pushStatus = 'none' WHERE id = ? AND notifiedAt IS NULL")
          .run(now, d.attemptId).changes;
        if (changed) {
          n++;
          broadcastReminder(this.ctx, d.reminderId, { due: d.attemptId });
          queuePush(this.ctx, d.reminderId, d.attemptId);
        }
      } catch (err) {
        console.error(`[heed] scheduler: could not deliver ${d.reminderId}`, err);
      }
    }
    return n;
  }

  private expireRings(): number {
    const cutoff = this.ctx.now() - this.ctx.timing.ringTimeoutMs;
    const rows = this.ctx.db
      .prepare(
        `SELECT id FROM delivery_attempts
          WHERE closedAt IS NULL AND shownAt IS NOT NULL AND shownAt <= ? AND answeredAt IS NULL AND initiatedBy != 'recipient'`,
      )
      .all(cutoff) as { id: string }[];
    return this.run(rows, "timeout");
  }

  private closeAbandoned(): number {
    const cutoff = this.ctx.now() - this.ctx.timing.abandonedSessionMs;
    const rows = this.ctx.db
      .prepare(
        `SELECT a.id FROM delivery_attempts a JOIN reminders r ON r.id = a.reminderId
          WHERE a.closedAt IS NULL AND a.answeredAt IS NOT NULL
            AND COALESCE(a.playbackCompletedAt, a.answeredAt) + r.durationMs * 2 <= ?`,
      )
      .all(cutoff) as { id: string }[];
    return this.run(rows, "interrupt");
  }

  private run(rows: { id: string }[], event: "timeout" | "interrupt"): number {
    let n = 0;
    for (const { id } of rows) {
      try {
        if (applyEvent(this.ctx, id, event).changed) n++;
      } catch (err) {
        console.error(`[heed] scheduler: ${event} failed for attempt ${id}`, err);
      }
    }
    return n;
  }
}
