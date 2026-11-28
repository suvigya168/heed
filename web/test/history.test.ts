import { describe, expect, it } from "vitest";
import type { Attempt, Reminder } from "../src/api/client";
import { buildTimeline, canRingAgain, filterHistory } from "../src/lib/history";

const user = (id: string, name: string) => ({ id, displayName: name, photoUrl: null });

function attempt(over: Partial<Attempt>): Attempt {
  return {
    id: `a${over.attemptNo ?? 1}`,
    attemptNo: 1,
    initiatedBy: "scheduler",
    notifiedAt: null,
    pushStatus: "none",
    pushDetail: null,
    shownAt: null,
    answeredAt: null,
    outcome: null,
    playbackCompletedAt: null,
    closedAt: null,
    createdAt: 0,
    ...over,
  };
}

function reminder(over: Partial<Reminder>): Reminder {
  return {
    id: "r",
    role: "sent",
    title: "t",
    status: "Scheduled",
    scheduledAt: 1000,
    createdAt: 100,
    heededAt: null,
    durationMs: 3000,
    mimeType: "audio/webm",
    sender: user("a", "Asha"),
    recipient: user("b", "Bilal"),
    attempts: [attempt({ createdAt: 100 })],
    ...over,
  };
}

describe("filterHistory", () => {
  const list = [
    reminder({ id: "old-sent", role: "sent", scheduledAt: 1000 }),
    reminder({ id: "new-received", role: "received", scheduledAt: 5000 }),
    reminder({ id: "mid-sent", role: "sent", scheduledAt: 3000 }),
    reminder({ id: "mid-sent-later-created", role: "sent", scheduledAt: 3000, createdAt: 200 }),
  ];
  it("All: everything, newest first (ties: newest created first)", () => {
    expect(filterHistory(list, "all").map((r) => r.id)).toEqual(["new-received", "mid-sent-later-created", "mid-sent", "old-sent"]);
  });
  it("Sent and Received", () => {
    expect(filterHistory(list, "sent").map((r) => r.id)).toEqual(["mid-sent-later-created", "mid-sent", "old-sent"]);
    expect(filterHistory(list, "received").map((r) => r.id)).toEqual(["new-received"]);
  });
  it("does not mutate the input", () => {
    const copy = list.map((r) => r.id);
    filterHistory(list, "all");
    expect(list.map((r) => r.id)).toEqual(copy);
  });
  it("empty in, empty out", () => {
    expect(filterHistory([], "received")).toEqual([]);
  });
});

describe("buildTimeline", () => {
  it("only Scheduled before anything happens", () => {
    expect(buildTimeline(reminder({})).map((e) => e.kind)).toEqual(["Scheduled"]);
  });

  it("the happy path: Scheduled, Rang, Delivered, Accepted, Played, Heeded with server times", () => {
    const r = reminder({
      status: "Heeded",
      heededAt: 1600,
      attempts: [
        attempt({ notifiedAt: 1000, pushStatus: "sent", shownAt: 1100, answeredAt: 1200, playbackCompletedAt: 1500, outcome: "Heeded", closedAt: 1600 }),
      ],
    });
    const t = buildTimeline(r);
    expect(t.map((e) => [e.kind, e.at])).toEqual([
      ["Scheduled", 100],
      ["Rang", 1000],
      ["Delivered", 1100],
      ["Accepted", 1200],
      ["Played", 1500],
      ["Heeded", 1600],
    ]);
    expect(t[1].note).toBe("Attempt 1 · push sent");
  });

  it("Missed, then Ring again, then Heeded: one reminder, two attempts", () => {
    const r = reminder({
      status: "Heeded",
      heededAt: 9000,
      attempts: [
        attempt({ attemptNo: 1, notifiedAt: 1000, shownAt: 1100, outcome: "Missed", closedAt: 1145 }),
        attempt({ attemptNo: 2, initiatedBy: "sender", notifiedAt: 5000, pushStatus: "failed", shownAt: 5100, answeredAt: 5200, playbackCompletedAt: 8000, outcome: "Heeded", closedAt: 9000 }),
      ],
    });
    const t = buildTimeline(r);
    expect(t.map((e) => e.kind)).toEqual(["Scheduled", "Rang", "Delivered", "Missed", "RangAgain", "Delivered", "Accepted", "Played", "Heeded"]);
    expect(t.find((e) => e.kind === "RangAgain")?.note).toBe("Attempt 2 · push failed");
    expect(t.filter((e) => e.kind === "Delivered").map((e) => e.attemptNo)).toEqual([1, 2]);
  });

  it("Interrupted and Ignored outcomes, and recipient Listen shown as opened from Pending", () => {
    const r = reminder({
      status: "Ignored",
      attempts: [
        attempt({ attemptNo: 1, notifiedAt: 1000, shownAt: 1100, answeredAt: 1150, outcome: "Interrupted", closedAt: 1300 }),
        attempt({ attemptNo: 2, initiatedBy: "recipient", notifiedAt: 2000, shownAt: 2000, answeredAt: 2000, playbackCompletedAt: 2500, outcome: "Ignored", closedAt: 2600 }),
      ],
    });
    const kinds = buildTimeline(r).map((e) => e.kind);
    expect(kinds).toEqual(["Scheduled", "Rang", "Delivered", "Accepted", "Interrupted", "ListenedAgain", "Played", "Ignored"]);
  });

  it("a session left after a full listen (outcome Played) adds no extra outcome event", () => {
    const r = reminder({
      status: "Played",
      attempts: [attempt({ notifiedAt: 1000, shownAt: 1100, answeredAt: 1200, playbackCompletedAt: 1500, outcome: "Played", closedAt: 1600 })],
    });
    expect(buildTimeline(r).map((e) => e.kind)).toEqual(["Scheduled", "Rang", "Delivered", "Accepted", "Played"]);
  });
});

describe("canRingAgain", () => {
  it("only the sender, only from retryable statuses, only with no open attempt", () => {
    const closed = [attempt({ closedAt: 5, outcome: "Missed" })];
    expect(canRingAgain(reminder({ status: "Missed", attempts: closed }))).toBe(true);
    expect(canRingAgain(reminder({ status: "Missed", role: "received", attempts: closed }))).toBe(false);
    expect(canRingAgain(reminder({ status: "Heeded", attempts: closed }))).toBe(false);
    expect(canRingAgain(reminder({ status: "Scheduled", attempts: closed }))).toBe(false);
    expect(canRingAgain(reminder({ status: "Delivered", attempts: [attempt({ shownAt: 1 })] }))).toBe(false);
  });
});
