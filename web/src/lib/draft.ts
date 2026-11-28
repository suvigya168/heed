import type { ContactOption, WhenResult } from "./parser";
import type { SpeechLang } from "./speech";
import { uuid } from "./uuid";

/**
 * The New Reminder draft. Kept in sessionStorage so a refresh, a speech
 * failure or going back a step never loses what was already said or chosen.
 * (The recording itself stays in memory only.)
 */
export interface Draft {
  lang: SpeechLang;
  transcript: string;
  recipient: ContactOption | null;
  when: Extract<WhenResult, { kind: "at" } | { kind: "relative" }> | null;
  title: string;
  titleEdited: boolean;
  requestId: string;
}

const KEY = "heed.newReminderDraft";

export function emptyDraft(): Draft {
  return { lang: "en-IN", transcript: "", recipient: null, when: null, title: "", titleEdited: false, requestId: uuid() };
}

export function loadDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) return { ...emptyDraft(), ...(JSON.parse(raw) as Partial<Draft>) };
  } catch {
    /* fall through */
  }
  return emptyDraft();
}

export function saveDraft(d: Draft): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* storage full or blocked: the in-memory draft still works */
  }
}

export function clearDraft(): void {
  sessionStorage.removeItem(KEY);
}
