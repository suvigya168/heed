import { NUMBER_PATTERN, normalise, toNumber } from "./normalise";

export const MIN_LEAD_MS = 10_000;

export type WhenResult =
  /** A clock time on a day. `assumed` = AM/PM was not said; the earliest upcoming one was picked (shown for review). */
  | { kind: "at"; at: number; assumed: boolean; dayGiven: boolean }
  /** "in 2 minutes": resolved when the reminder is scheduled, so recording time never makes it late. */
  | { kind: "relative"; offsetMs: number }
  /** A day was said but no time. */
  | { kind: "need_time"; day: number }
  /** The time on the day that was said has already passed. */
  | { kind: "past"; at: number }
  | { kind: "too_soon"; offsetMs: number }
  | { kind: "none" };

const UNIT_MS: [RegExp, number][] = [
  [/^(?:seconds?|secs?|sekand|second)$/, 1_000],
  [/^(?:minutes?|mins?|minat)$/, 60_000],
  [/^(?:hours?|hrs?|ghante|ghanta|ghanton)$/, 3_600_000],
];

function unitMs(word: string): number | null {
  for (const [re, ms] of UNIT_MS) if (re.test(word)) return ms;
  return null;
}

const UNIT_PATTERN = "(?:seconds?|secs?|second|minutes?|mins?|hours?|hrs?|ghante|ghanta)";

/** "in 2 minutes", "after 1 hour", "2 minute baad", "do minute mein", "in 1 hour 30 minutes", "half an hour". */
function parseRelative(s: string): number | null {
  if (/\b(?:in|after)\s+half\s+an?\s+hour\b/.test(s) || /\badha\s+ghanta\b/.test(s)) return 30 * 60_000;
  const pair = new RegExp(`(${NUMBER_PATTERN})\\s+${"(" + UNIT_PATTERN + ")"}`, "g");
  const lead = /\b(?:in|after)\s+/.test(s);
  const trail = /\b(?:baad|mein|me|later)\b/.test(s);
  if (!lead && !trail) return null;
  let total = 0;
  for (const m of s.matchAll(pair)) {
    const n = toNumber(m[1]);
    const u = unitMs(m[2]);
    if (n !== null && u !== null) total += n * u;
  }
  return total > 0 ? total : null;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  ravivar: 0,
  monday: 1,
  somvar: 1,
  tuesday: 2,
  mangalvar: 2,
  wednesday: 3,
  budhvar: 3,
  thursday: 4,
  guruvar: 4,
  friday: 5,
  shukravar: 5,
  saturday: 6,
  shanivar: 6,
};

/** Days ahead of today that were said, or null. */
function parseDay(s: string, now: Date): number | null {
  if (/\bday after tomorrow\b|\bparso\b|\bparson\b|\bparsoon\b/.test(s)) return 2;
  if (/\btomorrow\b|\bkal\b|\bkl\b/.test(s)) return 1;
  if (/\btoday\b|\baaj\b|\btonight\b|\baj\b/.test(s)) return 0;
  for (const [name, dow] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b${name}\\b`).test(s)) {
      const diff = (dow - now.getDay() + 7) % 7;
      return diff; // same weekday = today; handled by the past check below
    }
  }
  return null;
}

type Period = "morning" | "afternoon" | "evening" | "night" | null;

function parsePeriod(s: string): Period {
  if (/\b(?:morning|subah|savere)\b/.test(s)) return "morning";
  if (/\b(?:afternoon|dopahar|dopehar)\b/.test(s)) return "afternoon";
  if (/\b(?:evening|shaam|sham)\b/.test(s)) return "evening";
  if (/\b(?:night|tonight|raat|rat)\b/.test(s)) return "night";
  return null;
}

interface Clock {
  hour: number;
  minute: number;
  /** am/pm said, 24-hour form used, or a period word fixed it. */
  fixed: boolean;
}

/** "4 am", "9:45 pm", "16:00", "4 baje", "saadhe 4", "4 bajkar 30 minute", "noon". */
function parseClock(s: string): Clock | null {
  if (/\bnoon\b/.test(s)) return { hour: 12, minute: 0, fixed: true };
  if (/\bmidnight\b/.test(s)) return { hour: 0, minute: 0, fixed: true };

  let m = /\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/.exec(s);
  let hour: number;
  let minute: number;
  let ampm: string | undefined;
  if (m) {
    hour = Number(m[1]);
    minute = Number(m[2]);
    ampm = m[3];
  } else if ((m = /\b(\d{1,2})\s*(am|pm)\b/.exec(s))) {
    hour = Number(m[1]);
    minute = 0;
    ampm = m[2];
  } else if ((m = /\bsaadhe\s+(\d{1,2})\b/.exec(s))) {
    hour = Number(m[1]);
    minute = 30;
  } else if ((m = /\b(\d{1,2})\s+bajkar\s+(\d{1,2})(?:\s+minute)?\b/.exec(s))) {
    hour = Number(m[1]);
    minute = Number(m[2]);
  } else if ((m = /\b(\d{1,2})\s*(?:baje|oclock)\b/.exec(s)) || (m = /\bat\s+(\d{1,2})\b(?!\s*(?:second|sec|minute|min|hour|hr|ghant))/.exec(s))) {
    hour = Number(m[1]);
    minute = 0;
  } else {
    return null;
  }
  if (minute > 59 || hour > 23) return null;
  if (ampm) {
    if (hour < 1 || hour > 12) return null;
    if (ampm === "am") hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
    return { hour, minute, fixed: true };
  }
  if (hour >= 13 || hour === 0) return { hour, minute, fixed: true }; // 24-hour clock
  return { hour, minute, fixed: false };
}

/** Applies a period word (subah/morning, shaam/evening …) to a 1-12 hour. */
function applyPeriod(c: Clock, p: Period): Clock {
  if (c.fixed || !p) return c;
  let h = c.hour;
  if (p === "morning") h = h === 12 ? 0 : h;
  else if (p === "afternoon") h = h === 12 ? 12 : h < 6 ? h + 12 : h; // dopahar 2 baje = 14:00
  else if (p === "evening") h = h === 12 ? 12 : h + 12;
  else if (p === "night") h = h === 12 ? 0 : h >= 6 ? h + 12 : h; // raat 10 = 22:00, raat 2 = 02:00
  return { hour: h, minute: c.minute, fixed: true };
}

function at(now: Date, daysAhead: number, hour: number, minute: number): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, hour, minute, 0, 0);
  return d.getTime();
}

/**
 * Works out when, relative to `now`. Rules (SPEC 10): relative phrases;
 * day words; clock times with Hindi period words; no day + time already
 * passed today -> tomorrow; a minimum lead time of 10 seconds.
 */
export function parseWhen(transcript: string, nowMs: number): WhenResult {
  const s = normalise(transcript);
  const now = new Date(nowMs);

  const rel = parseRelative(s);
  if (rel !== null) return rel < MIN_LEAD_MS ? { kind: "too_soon", offsetMs: rel } : { kind: "relative", offsetMs: rel };

  const day = parseDay(s, now);
  const raw = parseClock(s);
  if (!raw) return day !== null ? { kind: "need_time", day } : { kind: "none" };
  const clock = applyPeriod(raw, parsePeriod(s));

  const days = day ?? 0;
  let assumed = false;
  let t: number;
  if (clock.fixed) {
    t = at(now, days, clock.hour, clock.minute);
  } else {
    // "at 4" with no AM/PM: the earliest of 4 AM / 4 PM still ahead on that day, flagged for review.
    assumed = true;
    const am = at(now, days, clock.hour, clock.minute);
    const pm = at(now, days, clock.hour + 12, clock.minute);
    t = am - nowMs >= MIN_LEAD_MS ? am : pm;
  }

  if (t - nowMs < MIN_LEAD_MS) {
    if (day === null) {
      // No day said and the time has passed today: use tomorrow.
      t = at(now, 1, new Date(t).getHours(), clock.minute);
      if (assumed) t = at(now, 1, clock.hour, clock.minute); // tomorrow's earliest: the AM one
    } else if (day === 0 && Object.keys(WEEKDAYS).some((w) => s.includes(w))) {
      t = at(now, 7, new Date(t).getHours(), clock.minute); // "on Monday" said on Monday after the time: next week
    } else {
      return t - nowMs > -60_000 && t - nowMs < MIN_LEAD_MS ? { kind: "too_soon", offsetMs: t - nowMs } : { kind: "past", at: t };
    }
  }
  return { kind: "at", at: t, assumed, dayGiven: day !== null };
}

/** Resolves a when-result to an absolute time at the moment of scheduling. */
export function resolveWhen(w: WhenResult, nowMs: number): number | null {
  if (w.kind === "at") return w.at;
  if (w.kind === "relative") return nowMs + w.offsetMs;
  return null;
}

/** Removes time words so they don't end up in the title. */
export function stripTimeWords(text: string): string {
  return text
    .replace(new RegExp(`\\b(?:in|after)\\s+${NUMBER_PATTERN}\\s+${UNIT_PATTERN}(?:\\s+(?:and\\s+)?${NUMBER_PATTERN}\\s+${UNIT_PATTERN})?\\b`, "gi"), " ")
    .replace(/\b(?:in|after)\s+half\s+an?\s+hour\b/gi, " ")
    .replace(/\b(?:the\s+)?day after tomorrow\b|\btomorrow\b|\btoday\b|\btonight\b/gi, " ")
    .replace(/\b(?:on\s+)?(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, " ")
    .replace(/\b(?:at\s+)?\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?\s?m\.?|p\.?\s?m\.?)?(?=\s|$)/gi, " ")
    .replace(/\b(?:in the\s+)?(?:morning|afternoon|evening|night)\b/gi, " ")
    .replace(/\bat\s*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();
}
