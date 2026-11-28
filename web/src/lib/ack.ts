/**
 * Voice acknowledgement words (SPEC section 12). Matching is whole-word, so
 * "book" never matches "ok", and a negation just before the word ("not done",
 * "nahi hua") never counts.
 */
const PHRASES: string[] = [
  // English
  "heeded",
  "heed",
  "okay",
  "ok",
  "done",
  "got it",
  // Hinglish
  "haan",
  "haa",
  "han",
  "theek hai",
  "thik hai",
  "theek he",
  "ho gaya",
  "ho gya",
  "ho gayi",
  // Devanagari
  "हीडेड",
  "हीड",
  "ओके",
  "ओकै",
  "डन",
  "गॉट इट",
  "हाँ",
  "हां",
  "हा",
  "ठीक है",
  "ठीक हैं",
  "हो गया",
  "हो गई",
];

const NEGATIONS = new Set(["not", "no", "dont", "don't", "nahi", "nahin", "mat", "नहीं", "नही", "मत", "never"]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}'\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w === "o.k" || w === "o.k." ? "ok" : w));
}

/** Returns the phrase heard (as the user said it), or null. */
export function matchAck(text: string): string | null {
  const w = words(text.replace(/\bo\.\s?k\.?/gi, "ok"));
  for (let i = 0; i < w.length; i++) {
    for (const phrase of PHRASES) {
      const p = phrase.split(" ");
      if (w.slice(i, i + p.length).join(" ") !== phrase) continue;
      const before = w.slice(Math.max(0, i - 2), i);
      if (before.some((b) => NEGATIONS.has(b))) continue;
      const after = w[i + p.length];
      if (after && NEGATIONS.has(after) && after !== "no") continue; // "done nahi"
      return w.slice(i, i + p.length).join(" ");
    }
  }
  return null;
}

export const UNDO_WINDOW_MS = 1_000;
