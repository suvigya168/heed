/**
 * Thin wrapper over the browser's Web Speech API (no paid services).
 * Every failure is reported as a kind with a plain message and keeps the
 * transcript heard so far, so the UI can always fall back to typing.
 */

export type SpeechLang = "en-IN" | "hi-IN";

export type SpeechErrorKind =
  | "unsupported" // no SpeechRecognition in this browser
  | "denied" // microphone or speech service blocked
  | "language" // the chosen language (usually Hindi) is not available
  | "network" // Chrome's recognition is an online service
  | "no_speech" // nothing was heard
  | "audio" // no microphone / capture failed
  | "aborted" // stopped before anything was recognised
  | "unknown";

/** Minimal shape of SpeechRecognition that this app uses (also what tests fake). */
export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export type RecognitionCtor = new () => RecognitionLike;

export function getRecognitionCtor(w: unknown = typeof window !== "undefined" ? window : undefined): RecognitionCtor | null {
  const win = w as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | undefined;
  return win?.SpeechRecognition ?? win?.webkitSpeechRecognition ?? null;
}

export function mapSpeechError(code: string): SpeechErrorKind {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "denied";
    case "language-not-supported":
      return "language";
    case "network":
      return "network";
    case "no-speech":
      return "no_speech";
    case "audio-capture":
      return "audio";
    case "aborted":
      return "aborted";
    default:
      return "unknown";
  }
}

export function speechErrorMessage(kind: SpeechErrorKind, lang: SpeechLang): string {
  switch (kind) {
    case "unsupported":
      return "Voice input is not available in this browser. Type the details instead, or use Chrome.";
    case "denied":
      return "Microphone access is blocked. Tap the lock icon in the address bar, allow Microphone, then try again. Or type instead.";
    case "language":
      return lang === "hi-IN"
        ? "Hindi voice input is not available here. Try English, or type instead."
        : "This language is not available for voice input here. Type instead.";
    case "network":
      return "Voice input needs an internet connection (Chrome sends speech to its online service). Check your connection or type instead.";
    case "no_speech":
      return "I didn't hear anything. Tap the mic and try again, or type instead.";
    case "audio":
      return "No microphone was found. Connect one, or type instead.";
    case "aborted":
      return "Listening stopped. Tap the mic to try again, or type instead.";
    default:
      return "Voice input stopped unexpectedly. Try again, or type instead.";
  }
}

export interface SpeechHandlers {
  /** Live text: everything final so far plus the current guess. */
  onTranscript(text: string, isFinal: boolean): void;
  onError(kind: SpeechErrorKind, message: string): void;
  /** Always called last, with the best transcript heard (possibly partial or empty). */
  onEnd(transcript: string): void;
}

/**
 * One listening session. Start it from a tap. It ends by itself after a
 * pause; stop() ends it early and keeps what was heard.
 */
export class SpeechSession {
  private rec: RecognitionLike | null = null;
  private finalText = "";
  private interimText = "";
  private ended = false;
  private errored = false;

  constructor(
    private ctor: RecognitionCtor | null,
    private lang: SpeechLang,
    private h: SpeechHandlers,
  ) {}

  get transcript(): string {
    return `${this.finalText} ${this.interimText}`.replace(/\s+/g, " ").trim();
  }

  start(): boolean {
    if (!this.ctor) {
      this.fail("unsupported");
      this.finish();
      return false;
    }
    let rec: RecognitionLike;
    try {
      rec = new this.ctor();
    } catch {
      this.fail("unsupported");
      this.finish();
      return false;
    }
    this.rec = rec;
    rec.lang = this.lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        const text = r[0]?.transcript ?? "";
        if (r.isFinal) this.finalText = `${this.finalText} ${text}`;
        else interim += ` ${text}`;
      }
      this.interimText = interim;
      this.h.onTranscript(this.transcript, interim.trim() === "");
    };
    rec.onerror = (ev) => this.fail(mapSpeechError(ev.error));
    rec.onend = () => this.finish();
    try {
      rec.start();
      return true;
    } catch {
      this.fail("unknown");
      this.finish();
      return false;
    }
  }

  /** Stop listening; whatever was heard is kept and delivered through onEnd. */
  stop(): void {
    try {
      this.rec?.stop();
    } catch {
      this.finish();
    }
  }

  /** Stop without waiting (e.g. leaving the screen). onEnd still fires once. */
  abort(): void {
    try {
      this.rec?.abort();
    } catch {
      /* ignore */
    }
    this.finish();
  }

  private fail(kind: SpeechErrorKind) {
    if (this.errored) return;
    // Stopping after something was heard is not an error worth showing.
    if (kind === "aborted" && this.transcript) return;
    this.errored = true;
    this.h.onError(kind, speechErrorMessage(kind, this.lang));
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    if (this.rec) {
      this.rec.onresult = null;
      this.rec.onerror = null;
      this.rec.onend = null;
    }
    this.h.onEnd(this.transcript);
  }
}
