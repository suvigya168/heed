import { matchPerson, type ContactOption, type PersonResult } from "./person";
import { parseWhen, stripTimeWords, type WhenResult } from "./time";

export { matchPerson, levenshtein, type ContactOption, type PersonResult } from "./person";
export { parseWhen, resolveWhen, MIN_LEAD_MS, type WhenResult } from "./time";
export { normalise } from "./normalise";

export const DEFAULT_TITLE = "Voice reminder";

export interface ParsedCommand {
  transcript: string;
  person: PersonResult;
  when: WhenResult;
  /** From "… to <title>", otherwise "Voice reminder". */
  title: string;
  /** True when the "to …" part was found (so the UI can show it came from speech). */
  titleFromSpeech: boolean;
}

/** "Remind Dad in one minute to take your medicine" -> "Take your medicine". */
export function extractTitle(transcript: string): string | null {
  const text = transcript.replace(/\s+/g, " ").trim();
  const remind = /\bremind\b/i.exec(text);
  const from = remind ? remind.index + remind[0].length : 0;
  const rest = text.slice(from);
  const to = /\bto\s+(.+)$/i.exec(rest);
  if (!to) return null;
  let title = stripTimeWords(to[1])
    .replace(/[.!?,;]+$/g, "")
    .trim();
  if (!title || title.split(" ").length > 20) return null;
  title = title.charAt(0).toUpperCase() + title.slice(1);
  return title.slice(0, 80);
}

/** Parses a spoken or typed command. Pure: no speech, no network, no clock except `nowMs`. */
export function parseCommand(transcript: string, contacts: ContactOption[], nowMs: number): ParsedCommand {
  const title = extractTitle(transcript);
  return {
    transcript,
    person: matchPerson(transcript, contacts),
    when: parseWhen(transcript, nowMs),
    title: title ?? DEFAULT_TITLE,
    titleFromSpeech: title !== null,
  };
}
