import { describe, expect, it } from "vitest";
import { ALLOWED, STATUSES, canTransition, next, type AttemptFacts, type EventType, type Status } from "../../src/domain/transitions.js";

/** SPEC section 7, written out independently of the implementation. */
const EXPECTED: Record<Status, Status[]> = {
  Scheduled: ["Delivered"],
  Delivered: ["Played", "Missed", "Ignored", "Interrupted", "Delivered"],
  Played: ["Heeded", "Ignored", "Delivered"],
  Heeded: [],
  Missed: ["Delivered"],
  Interrupted: ["Delivered"],
  Ignored: [],
};

const A = (over: Partial<AttemptFacts> = {}): AttemptFacts => ({
  attemptNo: 1,
  isCurrent: true,
  open: true,
  shown: false,
  answered: false,
  playbackCompleted: false,
  recipientInitiated: false,
  ...over,
});

const EVENTS: EventType[] = ["shown", "accept", "playback_complete", "timeout", "dismiss", "interrupt", "heeded", "retry"];

describe("status matrix: all 49 pairs", () => {
  const pairs = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const));
  it("has 49 pairs", () => expect(pairs).toHaveLength(49));

  it.each(pairs)("%s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(EXPECTED[from].includes(to));
  });

  it("allows exactly 11 transitions", () => {
    expect(ALLOWED.size).toBe(11);
  });

  it("no event, under any attempt facts, ever produces an unlisted transition", () => {
    const bools = [true, false];
    for (const from of STATUSES)
      for (const ev of EVENTS)
        for (const attemptNo of [1, 2])
          for (const isCurrent of bools)
            for (const open of bools)
              for (const shown of bools)
                for (const answered of bools)
                  for (const playbackCompleted of bools)
                    for (const recipientInitiated of bools) {
                      const r = next(from, ev, { attemptNo, isCurrent, open, shown, answered, playbackCompleted, recipientInitiated });
                      if (r.ok && r.changed) expect(EXPECTED[from]).toContain(r.status);
                    }
  });
});

describe("final statuses", () => {
  it.each(["Heeded", "Ignored"] as Status[])("%s refuses every event", (s) => {
    for (const ev of EVENTS) {
      const r = next(s, ev, A({ shown: true, answered: true, playbackCompleted: true }));
      expect(r).toMatchObject({ ok: false, error: "final" });
    }
  });
});

describe("shown", () => {
  it("Scheduled -> Delivered for attempt 1", () => {
    expect(next("Scheduled", "shown", A())).toEqual({ ok: true, status: "Delivered", changed: true });
  });
  it("is idempotent: a second shown changes nothing", () => {
    expect(next("Delivered", "shown", A({ shown: true }))).toEqual({ ok: true, status: "Delivered", changed: false });
  });
  it.each(["Missed", "Interrupted", "Played", "Delivered"] as Status[])("%s -> Delivered only via a new attempt", (s) => {
    expect(next(s, "shown", A({ attemptNo: 2 }))).toEqual({ ok: true, status: "Delivered", changed: s !== "Delivered" });
    if (s !== "Delivered") expect(next(s, "shown", A({ attemptNo: 1 })).ok).toBe(false);
  });
  it("refuses a closed or stale attempt", () => {
    expect(next("Scheduled", "shown", A({ open: false }))).toMatchObject({ ok: false, error: "attempt_closed" });
    expect(next("Missed", "shown", A({ attemptNo: 1, isCurrent: false }))).toMatchObject({ ok: false, error: "stale_attempt" });
  });
});

describe("accept (an event, not a status)", () => {
  it("records answering without changing status", () => {
    expect(next("Delivered", "accept", A({ shown: true }))).toEqual({ ok: true, status: "Delivered", changed: false });
  });
  it("needs the screen shown and an open attempt", () => {
    expect(next("Delivered", "accept", A())).toMatchObject({ ok: false, error: "not_shown" });
    expect(next("Delivered", "accept", A({ shown: true, open: false }))).toMatchObject({ ok: false, error: "attempt_closed" });
    expect(next("Scheduled", "accept", A({ shown: true })).ok).toBe(false);
  });
});

describe("playback_complete", () => {
  it("Delivered -> Played after Accept", () => {
    expect(next("Delivered", "playback_complete", A({ shown: true, answered: true }))).toEqual({ ok: true, status: "Played", changed: true });
  });
  it("needs Accept first", () => {
    expect(next("Delivered", "playback_complete", A({ shown: true }))).toMatchObject({ ok: false, error: "not_answered" });
  });
  it("a replay finishing changes nothing", () => {
    expect(next("Played", "playback_complete", A({ shown: true, answered: true, playbackCompleted: true }))).toEqual({
      ok: true,
      status: "Played",
      changed: false,
    });
  });
});

describe("timeout (server, 45 s from shownAt)", () => {
  it("Delivered -> Missed when shown and not answered", () => {
    expect(next("Delivered", "timeout", A({ shown: true }))).toEqual({ ok: true, status: "Missed", changed: true });
  });
  it("never after Accept, never before shown, never for recipient-initiated Listen", () => {
    expect(next("Delivered", "timeout", A({ shown: true, answered: true }))).toMatchObject({ ok: false, error: "already_answered" });
    expect(next("Delivered", "timeout", A()).ok).toBe(false);
    expect(next("Delivered", "timeout", A({ shown: true, recipientInitiated: true }))).toMatchObject({ ok: false, error: "no_timeout" });
  });
});

describe("dismiss (Not now)", () => {
  it("Delivered -> Ignored before playback; Played -> Ignored after listening", () => {
    expect(next("Delivered", "dismiss", A({ shown: true }))).toMatchObject({ ok: true, status: "Ignored" });
    expect(next("Played", "dismiss", A({ shown: true, answered: true, playbackCompleted: true, open: false }))).toMatchObject({
      ok: true,
      status: "Ignored",
    });
  });
  it("is refused for other statuses", () => {
    for (const s of ["Scheduled", "Missed", "Interrupted"] as Status[]) expect(next(s, "dismiss", A({ shown: true })).ok).toBe(false);
  });
});

describe("interrupt", () => {
  it("Delivered -> Interrupted when playback was left early", () => {
    expect(next("Delivered", "interrupt", A({ shown: true, answered: true }))).toMatchObject({ ok: true, status: "Interrupted" });
  });
  it("an unanswered ring is not interrupted (it resumes or times out)", () => {
    expect(next("Delivered", "interrupt", A({ shown: true }))).toMatchObject({ ok: false, error: "not_answered" });
  });
  it("completed playback stays Played", () => {
    expect(next("Played", "interrupt", A({ shown: true, answered: true, playbackCompleted: true }))).toEqual({
      ok: true,
      status: "Played",
      changed: false,
    });
  });
});

describe("heeded", () => {
  it("only after the current attempt's full playback", () => {
    expect(next("Played", "heeded", A({ shown: true, answered: true, playbackCompleted: true }))).toEqual({
      ok: true,
      status: "Heeded",
      changed: true,
    });
    expect(next("Delivered", "heeded", A({ shown: true, answered: true }))).toMatchObject({ ok: false, error: "not_listened" });
  });
  it("is blocked when a newer attempt has not been listened to, even though the status is still Played", () => {
    expect(next("Played", "heeded", A({ attemptNo: 2 }))).toMatchObject({ ok: false, error: "not_listened" });
  });
  it("is allowed from Pending after the session closed (Played, closed attempt)", () => {
    expect(next("Played", "heeded", A({ open: false, shown: true, answered: true, playbackCompleted: true })).ok).toBe(true);
  });
  it.each(["Scheduled", "Missed", "Interrupted"] as Status[])("refused while %s", (s) => {
    expect(next(s, "heeded", A({ shown: true, answered: true, playbackCompleted: true })).ok).toBe(false);
  });
});

describe("retry", () => {
  it.each(["Missed", "Interrupted", "Delivered", "Played"] as Status[])("allowed from %s with no open attempt; status waits for shown", (s) => {
    expect(next(s, "retry", A({ open: false, shown: true }))).toEqual({ ok: true, status: s, changed: false });
  });
  it("needs no open attempt", () => {
    expect(next("Delivered", "retry", A({ shown: true }))).toMatchObject({ ok: false, error: "attempt_active" });
  });
  it("is refused before delivery", () => {
    expect(next("Scheduled", "retry", A({ open: false }))).toMatchObject({ ok: false, error: "not_due" });
  });
});

it("an invalid transition returns an error, not a status", () => {
  const r = next("Scheduled", "heeded", A());
  expect(r.ok).toBe(false);
  if (!r.ok) {
    expect(r.error).toBe("invalid_transition");
    expect(r.message).toMatch(/Heeded/);
  }
});
