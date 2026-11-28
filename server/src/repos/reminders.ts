import type { DB } from "../db/db.js";
import type { PublicUser } from "./contacts.js";

export type ReminderStatus = "Scheduled" | "Delivered" | "Played" | "Heeded" | "Missed" | "Interrupted" | "Ignored";

export interface ReminderRow {
  id: string;
  senderId: string;
  recipientId: string;
  title: string;
  audioPath: string;
  mimeType: string;
  durationMs: number;
  scheduledAt: number;
  status: ReminderStatus;
  createdAt: number;
  heededAt: number | null;
  clientRequestId: string | null;
}

export interface AttemptRow {
  id: string;
  reminderId: string;
  attemptNo: number;
  initiatedBy: "scheduler" | "sender" | "recipient";
  notifiedAt: number | null;
  pushStatus: "sent" | "unsupported" | "failed" | "none";
  shownAt: number | null;
  answeredAt: number | null;
  outcome: string | null;
  playbackCompletedAt: number | null;
  closedAt: number | null;
  createdAt: number;
}

/**
 * The single authorisation gate for reminders: returns the row only when the
 * user is its sender, or its recipient once it is due (a recipient never sees
 * a reminder before its time). Everyone else gets undefined (callers send 404).
 */
export function getReminderFor(db: DB, userId: string, id: string, now: number): ReminderRow | undefined {
  return db
    .prepare("SELECT * FROM reminders WHERE id = ? AND (senderId = ? OR (recipientId = ? AND scheduledAt <= ?))")
    .get(id, userId, userId, now) as ReminderRow | undefined;
}

export function listRemindersFor(
  db: DB,
  userId: string,
  now: number,
  opts: { role?: "sent" | "received"; status?: ReminderStatus; withUserId?: string },
): ReminderRow[] {
  const where: string[] = [];
  const args: unknown[] = [];
  // "with" narrows to reminders between the caller and one other person (per-contact History).
  const w = opts.withUserId;
  if (opts.role === "sent") {
    where.push(w ? "senderId = ? AND recipientId = ?" : "senderId = ?");
    args.push(userId, ...(w ? [w] : []));
  } else if (opts.role === "received") {
    where.push(w ? "recipientId = ? AND senderId = ? AND scheduledAt <= ?" : "recipientId = ? AND scheduledAt <= ?");
    args.push(userId, ...(w ? [w] : []), now);
  } else if (w) {
    where.push("((senderId = ? AND recipientId = ?) OR (recipientId = ? AND senderId = ? AND scheduledAt <= ?))");
    args.push(userId, w, userId, w, now);
  } else {
    where.push("(senderId = ? OR (recipientId = ? AND scheduledAt <= ?))");
    args.push(userId, userId, now);
  }
  if (opts.status) {
    where.push("status = ?");
    args.push(opts.status);
  }
  return db
    .prepare(`SELECT * FROM reminders WHERE ${where.join(" AND ")} ORDER BY scheduledAt DESC, createdAt DESC LIMIT 200`)
    .all(...args) as ReminderRow[];
}

export function attemptsFor(db: DB, reminderId: string): AttemptRow[] {
  return db.prepare("SELECT * FROM delivery_attempts WHERE reminderId = ? ORDER BY attemptNo").all(reminderId) as AttemptRow[];
}

function publicUser(db: DB, id: string): PublicUser {
  const u = db.prepare("SELECT id, displayName FROM users WHERE id = ?").get(id) as
    | { id: string; displayName: string | null }
    | undefined;
  return { id, displayName: u?.displayName ?? null, photoUrl: null };
}

/** What sender and recipient may see. Never includes file paths. */
export function toReminderView(db: DB, viewerId: string, r: ReminderRow, withAttempts = false) {
  return {
    id: r.id,
    role: r.senderId === viewerId ? ("sent" as const) : ("received" as const),
    title: r.title,
    status: r.status,
    scheduledAt: r.scheduledAt,
    createdAt: r.createdAt,
    heededAt: r.heededAt,
    durationMs: r.durationMs,
    mimeType: r.mimeType,
    sender: publicUser(db, r.senderId),
    recipient: publicUser(db, r.recipientId),
    ...(withAttempts ? { attempts: attemptsFor(db, r.id) } : {}),
  };
}
