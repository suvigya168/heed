import type { Attempt, Reminder, ReminderStatus } from "../api/client";
import { t, type Key } from "../i18n";

export type HistoryTab = "all" | "sent" | "received";

/** History list: filter by role, newest first (by scheduled time, then creation). */
export function filterHistory(reminders: Reminder[], tab: HistoryTab): Reminder[] {
  return reminders
    .filter((r) => tab === "all" || r.role === tab)
    .slice()
    .sort((a, b) => b.scheduledAt - a.scheduledAt || b.createdAt - a.createdAt);
}

export type TimelineKind = ReminderStatus | "Rang" | "RangAgain" | "Accepted" | "ListenedAgain";

export interface TimelineEvent {
  kind: TimelineKind;
  label: string;
  at: number;
  /** e.g. "Attempt 2", "Push: sent". */
  note?: string;
  attemptNo?: number;
}

export const PUSH_LABEL: Record<Attempt["pushStatus"], Key> = {
  sent: "detail.pushSent",
  failed: "detail.pushFailed",
  none: "detail.pushNone",
  unsupported: "detail.pushUnsupported",
};

/**
 * Builds the Reminder Detail timeline purely from server data: creation,
 * each attempt's notified / shown (Delivered) / accepted / played / outcome
 * timestamps, and heededAt. Nothing is inferred that the server did not record.
 */
export function buildTimeline(r: Reminder): TimelineEvent[] {
  const ev: TimelineEvent[] = [{ kind: "Scheduled", label: t("status.Scheduled"), at: r.createdAt }];
  for (const a of r.attempts ?? []) {
    const tag = t("detail.attemptN", { n: a.attemptNo });
    if (a.notifiedAt !== null && a.initiatedBy !== "recipient") {
      ev.push({
        kind: a.attemptNo === 1 ? "Rang" : "RangAgain",
        label: a.attemptNo === 1 ? t("detail.rang") : t("detail.rangAgain"),
        at: a.notifiedAt,
        note: `${tag} · ${t(PUSH_LABEL[a.pushStatus])}`,
        attemptNo: a.attemptNo,
      });
    }
    if (a.initiatedBy === "recipient" && a.shownAt !== null) {
      ev.push({ kind: "ListenedAgain", label: t("detail.openedFromPending"), at: a.shownAt, note: tag, attemptNo: a.attemptNo });
    } else if (a.shownAt !== null) {
      ev.push({ kind: "Delivered", label: t("status.Delivered"), at: a.shownAt, note: tag, attemptNo: a.attemptNo });
    }
    if (a.answeredAt !== null && a.initiatedBy !== "recipient") {
      ev.push({ kind: "Accepted", label: t("detail.accepted"), at: a.answeredAt, note: tag, attemptNo: a.attemptNo });
    }
    if (a.playbackCompletedAt !== null) {
      ev.push({ kind: "Played", label: t("detail.playedToEnd"), at: a.playbackCompletedAt, note: tag, attemptNo: a.attemptNo });
    }
    if (a.closedAt !== null && (a.outcome === "Missed" || a.outcome === "Interrupted" || a.outcome === "Ignored")) {
      const label = a.outcome === "Ignored" ? t("detail.ignoredNotNow") : t(`status.${a.outcome}` as Key);
      ev.push({ kind: a.outcome, label, at: a.closedAt, note: tag, attemptNo: a.attemptNo });
    }
  }
  if (r.heededAt !== null) ev.push({ kind: "Heeded", label: t("status.Heeded"), at: r.heededAt });
  // Stable chronological order; same-time events keep the order above.
  return ev.map((e, i) => ({ e, i })).sort((x, y) => x.e.at - y.e.at || x.i - y.i).map((x) => x.e);
}

/** Ring again is offered only where the server would allow it. */
export function canRingAgain(r: Reminder): boolean {
  if (r.role !== "sent") return false;
  if (!["Missed", "Interrupted", "Delivered", "Played"].includes(r.status)) return false;
  const last = r.attempts?.[r.attempts.length - 1];
  return !!last && last.closedAt !== null;
}
