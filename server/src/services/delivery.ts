import crypto from "node:crypto";
import type { AppContext } from "../context.js";
import { next, type AttemptFacts, type EventType, type Status } from "../domain/transitions.js";
import { HttpError } from "../lib/http.js";
import { queuePush } from "../push/notify.js";
import { attemptsFor, toReminderView, type AttemptRow, type ReminderRow } from "../repos/reminders.js";

const ERROR_STATUS: Record<string, number> = { final: 409, stale_attempt: 409, attempt_closed: 409, attempt_active: 409 };

function facts(attempt: AttemptRow, latestNo: number): AttemptFacts {
  return {
    attemptNo: attempt.attemptNo,
    isCurrent: attempt.attemptNo === latestNo,
    open: attempt.closedAt === null,
    shown: attempt.shownAt !== null,
    answered: attempt.answeredAt !== null,
    playbackCompleted: attempt.playbackCompletedAt !== null,
    recipientInitiated: attempt.initiatedBy === "recipient",
  };
}

function latestAttempt(ctx: AppContext, reminderId: string): AttemptRow {
  return ctx.db
    .prepare("SELECT * FROM delivery_attempts WHERE reminderId = ? ORDER BY attemptNo DESC LIMIT 1")
    .get(reminderId) as AttemptRow;
}

/** Tells exactly the sender and the recipient that a reminder changed. Call after commit. */
export function broadcastReminder(ctx: AppContext, reminderId: string, extra?: { due?: string }): void {
  const r = ctx.db.prepare("SELECT * FROM reminders WHERE id = ?").get(reminderId) as ReminderRow | undefined;
  if (!r) return;
  const serverNow = ctx.now();
  // A recipient never hears about a reminder before its scheduled time.
  const audience = r.scheduledAt <= serverNow ? [r.senderId, r.recipientId] : [r.senderId];
  for (const userId of new Set(audience)) {
    ctx.hub.send(userId, "reminder.updated", { reminder: toReminderView(ctx.db, userId, r, true), serverNow });
  }
  if (extra?.due) {
    ctx.hub.send(r.recipientId, "reminder.due", { reminderId: r.id, attemptId: extra.due, serverNow });
  }
}

/**
 * Applies one event to one attempt inside a single transaction: checks the
 * rule, updates the attempt's facts, and sets the reminder status. Throws
 * HttpError for a refused event. Broadcasts the new state after commit.
 */
export function applyEvent(ctx: AppContext, attemptId: string, event: EventType): { reminderId: string; changed: boolean } {
  const result = ctx.db.transaction(() => {
    const attempt = ctx.db.prepare("SELECT * FROM delivery_attempts WHERE id = ?").get(attemptId) as AttemptRow | undefined;
    if (!attempt) throw new HttpError(404, "not_found", "Attempt not found.");
    const reminder = ctx.db.prepare("SELECT * FROM reminders WHERE id = ?").get(attempt.reminderId) as ReminderRow;
    const latest = latestAttempt(ctx, reminder.id);
    const decision = next(reminder.status, event, facts(attempt, latest.attemptNo));
    if (!decision.ok) {
      throw new HttpError(ERROR_STATUS[decision.error] ?? 409, decision.error, decision.message);
    }

    // Showing a new incoming screen is refused while another session is open.
    if (event === "shown" && attempt.shownAt === null) assertNoActiveSession(ctx, reminder.recipientId, attempt.id);

    const now = ctx.now();
    const a = attempt;
    const set: Partial<AttemptRow> = {};
    switch (event) {
      case "shown":
        if (a.shownAt === null) set.shownAt = now;
        if (a.notifiedAt === null) set.notifiedAt = now;
        break;
      case "accept":
        if (a.answeredAt === null) set.answeredAt = now;
        break;
      case "playback_complete":
        if (a.playbackCompletedAt === null) set.playbackCompletedAt = now;
        break;
      case "timeout":
        Object.assign(set, { outcome: "Missed", closedAt: now });
        break;
      case "dismiss":
        Object.assign(set, { outcome: "Ignored", closedAt: a.closedAt ?? now });
        break;
      case "interrupt":
        Object.assign(set, { outcome: decision.status === "Played" ? "Played" : "Interrupted", closedAt: now });
        break;
      case "heeded":
        Object.assign(set, { outcome: "Heeded", closedAt: a.closedAt ?? now });
        break;
      case "retry":
        break;
    }
    const keys = Object.keys(set) as (keyof AttemptRow)[];
    if (keys.length) {
      ctx.db
        .prepare(`UPDATE delivery_attempts SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`)
        .run({ ...set, id: a.id });
    }
    let changed = keys.length > 0;
    if (decision.changed) {
      ctx.db
        .prepare("UPDATE reminders SET status = ?, heededAt = COALESCE(heededAt, ?) WHERE id = ?")
        .run(decision.status, decision.status === "Heeded" ? now : null, reminder.id);
      changed = true;
    }
    return { reminderId: reminder.id, changed };
  })();
  if (result.changed) broadcastReminder(ctx, result.reminderId);
  return result;
}

/**
 * Starts a new attempt on the same reminder (same audio, never a copy).
 * by "sender": Ring again; the recipient is notified and the ring + 45 s timeout apply.
 * by "recipient": Listen from Pending; shown and answered at once, no ring, no timeout.
 */
export function startNewAttempt(ctx: AppContext, reminderId: string, by: "sender" | "recipient"): string {
  const attemptId = ctx.db.transaction(() => {
    const reminder = ctx.db.prepare("SELECT * FROM reminders WHERE id = ?").get(reminderId) as ReminderRow;
    const latest = latestAttempt(ctx, reminderId);
    const decision = next(reminder.status, "retry", facts(latest, latest.attemptNo));
    if (!decision.ok) throw new HttpError(409, decision.error, decision.message);
    if (by === "recipient" && reminder.status !== "Missed" && reminder.status !== "Interrupted") {
      throw new HttpError(409, "invalid_transition", "Listen starts a new attempt only for Missed or Interrupted reminders.");
    }
    if (by === "recipient") assertNoActiveSession(ctx, reminder.recipientId, null);

    const now = ctx.now();
    const id = crypto.randomUUID();
    ctx.db
      .prepare(
        `INSERT INTO delivery_attempts (id, reminderId, attemptNo, initiatedBy, notifiedAt, pushStatus, shownAt, answeredAt, createdAt)
         VALUES (?, ?, ?, ?, ?, 'none', ?, ?, ?)`,
      )
      .run(id, reminderId, latest.attemptNo + 1, by, now, by === "recipient" ? now : null, by === "recipient" ? now : null, now);
    if (by === "recipient") {
      // Shown immediately: Missed/Interrupted -> Delivered through the same rule.
      const shown = next(reminder.status, "shown", {
        attemptNo: latest.attemptNo + 1,
        isCurrent: true,
        open: true,
        shown: false,
        answered: false,
        playbackCompleted: false,
        recipientInitiated: true,
      });
      if (!shown.ok) throw new HttpError(409, shown.error, shown.message);
      ctx.db.prepare("UPDATE reminders SET status = ? WHERE id = ?").run(shown.status, reminderId);
    }
    return id;
  })();
  broadcastReminder(ctx, reminderId, by === "sender" ? { due: attemptId } : undefined);
  // Ring again notifies the recipient's devices too; Listen is the recipient's own action, so no push.
  if (by === "sender") queuePush(ctx, reminderId, attemptId);
  return attemptId;
}

/** One incoming or playback session at a time per user. */
export function assertNoActiveSession(ctx: AppContext, userId: string, exceptAttemptId: string | null): void {
  const active = ctx.db
    .prepare(
      `SELECT a.id, a.reminderId FROM delivery_attempts a JOIN reminders r ON r.id = a.reminderId
        WHERE r.recipientId = ? AND a.shownAt IS NOT NULL AND a.closedAt IS NULL AND a.id IS NOT ?
        LIMIT 1`,
    )
    .get(userId, exceptAttemptId) as { id: string; reminderId: string } | undefined;
  if (active) {
    throw new HttpError(409, "busy", "Finish the reminder that is already open first.", {
      activeAttemptId: active.id,
      activeReminderId: active.reminderId,
    });
  }
}

/**
 * The recipient's incoming queue: the session already on screen if any,
 * otherwise the earliest delivered-but-not-shown attempt (by scheduledAt,
 * then createdAt). Returns the head and how many wait behind it.
 */
export function incomingFor(ctx: AppContext, userId: string) {
  const rows = ctx.db
    .prepare(
      `SELECT a.id AS attemptId, r.id AS reminderId
         FROM delivery_attempts a JOIN reminders r ON r.id = a.reminderId
        WHERE r.recipientId = ? AND a.closedAt IS NULL AND a.notifiedAt IS NOT NULL
          AND r.status NOT IN ('Heeded', 'Ignored')
          AND a.attemptNo = (SELECT MAX(attemptNo) FROM delivery_attempts x WHERE x.reminderId = r.id)
        ORDER BY (a.shownAt IS NULL), r.scheduledAt, r.createdAt, a.createdAt`,
    )
    .all(userId) as { attemptId: string; reminderId: string }[];
  const head = rows[0];
  let current = null;
  if (head) {
    const r = ctx.db.prepare("SELECT * FROM reminders WHERE id = ?").get(head.reminderId) as ReminderRow;
    const view = toReminderView(ctx.db, userId, r, true);
    current = { reminder: view, attempt: attemptsFor(ctx.db, r.id).find((a) => a.id === head.attemptId)! };
  }
  return {
    current,
    queued: Math.max(0, rows.length - 1),
    ringTimeoutMs: ctx.timing.ringTimeoutMs,
    serverNow: ctx.now(),
  };
}

export type { Status };
