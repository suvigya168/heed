import { normalise } from "./normalise";

export interface ContactOption {
  /** The registered user's id (what a reminder is sent to). */
  userId: string;
  /** The name the user saved. */
  name: string;
}

export type PersonResult =
  | { kind: "match"; contact: ContactOption }
  | { kind: "ambiguous"; options: ContactOption[]; heard: string }
  | { kind: "unknown"; heard: string }
  | { kind: "none" };

/** Common family words that mean the same person. */
const ALIAS_GROUPS: string[][] = [
  ["dad", "daddy", "papa", "pappa", "papa ji", "pitaji", "father", "dady", "pa"],
  ["mum", "mummy", "mom", "mommy", "maa", "ma", "mother", "mumma", "mamma", "mummi", "mamma"],
];

/** Words that are never a person's name in a command. */
const STOP = new Set(
  (
    "remind reminder me to at in on the a an and please send tell for by of ko ki ke yaad dilao dilana karo bolo " +
    "today tomorrow tonight day after aaj kal parso parson subah dopahar shaam raat morning afternoon evening night " +
    "am pm baje bajkar oclock minute minutes min mins second seconds sec secs hour hours hr hrs ghante ghanta baad mein me " +
    "monday tuesday wednesday thursday friday saturday sunday next this " +
    "somvar mangalvar budhvar guruvar shukravar shanivar ravivar saadhe noon midnight"
  ).split(" "),
);

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Short words must match exactly; longer ones may be off by one letter (or two for 7+). */
function close(a: string, b: string): boolean {
  if (a === b) return true;
  const len = Math.min(a.length, b.length);
  if (len <= 3) return false;
  return levenshtein(a, b) <= (len >= 7 ? 2 : 1);
}

function aliasGroup(word: string): string[] | null {
  return ALIAS_GROUPS.find((g) => g.includes(word)) ?? null;
}

/** The word right after "remind", or right before "ko", if any. */
function heardName(tokens: string[]): string | null {
  const r = tokens.indexOf("remind");
  if (r >= 0 && tokens[r + 1] && !STOP.has(tokens[r + 1])) return tokens[r + 1];
  const k = tokens.indexOf("ko");
  if (k > 0 && !STOP.has(tokens[k - 1]) && !/^\d/.test(tokens[k - 1])) return tokens[k - 1];
  return null;
}

/**
 * Finds who the command is for among the user's On Heed contacts.
 * Exact name and alias matches win over fuzzy ones. Several candidates are
 * returned as "ambiguous" so the user picks; nothing is guessed.
 */
export function matchPerson(transcript: string, contacts: ContactOption[]): PersonResult {
  const tokens = normalise(transcript).split(" ").filter(Boolean);
  const words = tokens.filter((t) => !STOP.has(t) && !/^\d/.test(t) && !t.includes(":"));
  const heard = heardName(tokens);

  const indexed = contacts.map((c) => ({ c, parts: normalise(c.name).split(" ").filter(Boolean) }));
  const exact = new Map<string, ContactOption>();
  const fuzzy = new Map<string, ContactOption>();

  for (const w of words) {
    const group = aliasGroup(w);
    for (const { c, parts } of indexed) {
      const full = parts.join(" ");
      if (parts.includes(w) || full === w) exact.set(c.userId, c);
      else if (group && parts.some((p) => group.includes(p))) exact.set(c.userId, c);
      else if (parts.some((p) => close(p, w))) fuzzy.set(c.userId, c);
    }
  }
  // A two-word name said in full ("Bilal Ahmed") beats first-name matches.
  const fullName = new Map<string, ContactOption>();
  for (let i = 0; i + 1 < tokens.length; i++) {
    const pair = `${tokens[i]} ${tokens[i + 1]}`;
    for (const { c, parts } of indexed) if (parts.length > 1 && parts.join(" ") === pair) fullName.set(c.userId, c);
  }

  const found = [...(fullName.size ? fullName : exact.size ? exact : fuzzy).values()];
  if (found.length === 1) return { kind: "match", contact: found[0] };
  if (found.length > 1) return { kind: "ambiguous", options: found, heard: heard ?? words[0] ?? "" };
  if (heard) return { kind: "unknown", heard };
  return { kind: "none" };
}
