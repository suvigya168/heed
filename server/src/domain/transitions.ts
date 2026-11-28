/**
 * Reminder status rules (SPEC section 7). Pure: no I/O, no clock.
 *
 * Statuses describe the reminder; "answered", "shown" and "playback complete"
 * are facts about a delivery attempt. Only the transitions in ALLOWED can
 * ever happen, and only through the events and guards in next().
 */
export const STATUSES = ["Scheduled", "Delivered", "Played", "Heeded", "Missed", "Interrupted", "Ignored"] as const;
export type Status = (typeof STATUSES)[number];

export const FINAL: ReadonlySet<Status> = new Set<Status>(["Heeded", "Ignored"]);

/** Statuses from which a new attempt may be started (retry / recipient Listen). */
export const RETRYABLE: ReadonlySet<Status> = new Set<Status>(["Missed", "Interrupted", "Delivered", "Played"]);

/** Every allowed status change, and nothing else. */
export const ALLOWED: ReadonlySet<string> = new Set([
  "Scheduled>Delivered", // attempt 1's incoming screen rendered
  "Delivered>Played", // first complete playback of the current attempt
  "Delivered>Missed", // 45 s from shownAt without Accept
  "Delivered>Ignored", // Not now before playback
  "Delivered>Interrupted", // left playback early / playback never started
  "Played>Heeded", // explicit Heeded only
  "Played>Ignored", // Not now after listening
  // A new attempt's incoming screen rendered (retry or recipient Listen):
  "Missed>Delivered",
  "Interrupted>Delivered",
  "Played>Delivered",
  "Delivered>Delivered",
]);

export function canTransition(from: Status, to: Status): boolean {
  return ALLOWED.has(`${from}>${to}`);
}

export type EventType = "shown" | "accept" | "playback_complete" | "timeout" | "dismiss" | "interrupt" | "heeded" | "retry";

/** Facts about the attempt an event refers to. */
export interface AttemptFacts {
  attemptNo: number;
  /** It is the reminder's latest attempt. */
  isCurrent: boolean;
  open: boolean;
  shown: boolean;
  answered: boolean;
  playbackCompleted: boolean;
  recipientInitiated: boolean;
}

export type TransitionError =
  | "final"
  | "stale_attempt"
  | "attempt_closed"
  | "attempt_active"
  | "not_shown"
  | "not_answered"
  | "not_listened"
  | "already_answered"
  | "no_timeout"
  | "not_due"
  | "invalid_transition";

export type Result =
  | { ok: true; status: Status; changed: boolean }
  | { ok: false; error: TransitionError; message: string };

const ok = (status: Status, from: Status): Result => ({ ok: true, status, changed: status !== from });
const fail = (error: TransitionError, message: string): Result => ({ ok: false, error, message });

/**
 * Decides the result of an event. Same-status results (accept, a repeated
 * shown, a replay finishing, leaving after a full listen) are events on the
 * attempt that change no status. A status change is only ever one of ALLOWED.
 */
export function next(status: Status, event: EventType, a: AttemptFacts): Result {
  const r = decide(status, event, a);
  if (r.ok && r.changed && !canTransition(status, r.status)) {
    // Defensive: the rules below must never produce an unlisted transition.
    return fail("invalid_transition", `${status} -> ${r.status} is not allowed`);
  }
  return r;
}

function decide(status: Status, event: EventType, a: AttemptFacts): Result {
  if (FINAL.has(status)) return fail("final", `This reminder is already ${status}.`);
  if (!a.isCurrent) return fail("stale_attempt", "This is not the reminder's latest attempt.");

  switch (event) {
    case "retry":
      if (!RETRYABLE.has(status)) return fail("not_due", "The reminder has not been delivered yet.");
      if (a.open) return fail("attempt_active", "The current attempt is still in progress.");
      return ok(status, status); // status changes only when the new attempt is shown

    case "shown":
      if (!a.open) return fail("attempt_closed", "This attempt has ended.");
      if (a.shown) return ok(status, status); // idempotent
      if (status === "Scheduled" && a.attemptNo === 1) return ok("Delivered", status);
      if (a.attemptNo > 1 && RETRYABLE.has(status)) return ok("Delivered", status);
      return fail("invalid_transition", `Cannot show attempt ${a.attemptNo} while ${status}.`);

    case "accept":
      if (status !== "Delivered") return fail("invalid_transition", `Cannot accept while ${status}.`);
      if (!a.open) return fail("attempt_closed", "This attempt has ended.");
      if (!a.shown) return fail("not_shown", "The incoming screen was not shown.");
      return ok(status, status); // answered is an event, not a status

    case "playback_complete":
      if (!a.open) return fail("attempt_closed", "This attempt has ended.");
      if (!a.answered) return fail("not_answered", "Accept before listening.");
      if (status === "Delivered") return ok("Played", status);
      if (status === "Played" && a.playbackCompleted) return ok(status, status); // a replay finished
      return fail("invalid_transition", `Cannot complete playback while ${status}.`);

    case "timeout":
      if (status !== "Delivered" || !a.open || !a.shown) return fail("invalid_transition", "Nothing is ringing.");
      if (a.answered) return fail("already_answered", "The reminder was accepted.");
      if (a.recipientInitiated) return fail("no_timeout", "A reminder you opened yourself does not time out.");
      return ok("Missed", status);

    case "dismiss":
      if (status === "Delivered") {
        if (!a.open) return fail("attempt_closed", "This attempt has ended.");
        if (!a.shown) return fail("not_shown", "The incoming screen was not shown.");
        return ok("Ignored", status);
      }
      if (status === "Played") return ok("Ignored", status);
      return fail("invalid_transition", `Cannot dismiss while ${status}.`);

    case "interrupt":
      if (!a.open) return fail("attempt_closed", "This attempt has ended.");
      if (status === "Delivered") {
        if (!a.answered) return fail("not_answered", "Nothing was playing.");
        return ok("Interrupted", status);
      }
      if (status === "Played") return ok(status, status); // completed playback stays Played
      return fail("invalid_transition", `Cannot interrupt while ${status}.`);

    case "heeded":
      if (status === "Played" && a.playbackCompleted) return ok("Heeded", status);
      if (status === "Delivered" || (status === "Played" && !a.playbackCompleted)) {
        return fail("not_listened", "Listen till the end to acknowledge.");
      }
      return fail("invalid_transition", `Cannot mark Heeded while ${status}.`);
  }
}
