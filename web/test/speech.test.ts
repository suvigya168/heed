import { beforeEach, describe, expect, it } from "vitest";
import { SpeechSession, getRecognitionCtor, mapSpeechError, type RecognitionLike, type SpeechErrorKind } from "../src/lib/speech";

/** A scriptable stand-in for the browser's SpeechRecognition. */
class FakeRecognition implements RecognitionLike {
  static last: FakeRecognition | null = null;
  static throwOnStart = false;
  lang = "";
  continuous = true;
  interimResults = false;
  maxAlternatives = 0;
  onresult: RecognitionLike["onresult"] = null;
  onerror: RecognitionLike["onerror"] = null;
  onend: RecognitionLike["onend"] = null;
  started = false;
  private results: { transcript: string; isFinal: boolean }[] = [];

  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    if (FakeRecognition.throwOnStart) throw new Error("InvalidStateError");
    this.started = true;
  }
  stop() {
    this.onend?.();
  }
  abort() {
    this.onerror?.({ error: "aborted" });
    this.onend?.();
  }
  // --- test controls ---
  say(text: string, isFinal: boolean) {
    const idx = this.results.length && !this.results[this.results.length - 1].isFinal ? this.results.length - 1 : this.results.length;
    this.results[idx] = { transcript: text, isFinal };
    const results = this.results.map((r) => Object.assign([{ transcript: r.transcript }], { isFinal: r.isFinal }));
    this.onresult?.({ resultIndex: idx, results });
  }
  fail(code: string) {
    this.onerror?.({ error: code });
    this.onend?.();
  }
  end() {
    this.onend?.();
  }
}

function session(lang: "en-IN" | "hi-IN" = "en-IN", ctor: typeof FakeRecognition | null = FakeRecognition) {
  const log = { live: [] as string[], errors: [] as SpeechErrorKind[], messages: [] as string[], ended: [] as string[] };
  const s = new SpeechSession(ctor, lang, {
    onTranscript: (t) => log.live.push(t),
    onError: (k, m) => {
      log.errors.push(k);
      log.messages.push(m);
    },
    onEnd: (t) => log.ended.push(t),
  });
  return { s, log };
}

beforeEach(() => {
  FakeRecognition.last = null;
  FakeRecognition.throwOnStart = false;
});

describe("speech: success", () => {
  it("configures the recognizer and streams a live transcript", () => {
    const { s, log } = session("hi-IN");
    expect(s.start()).toBe(true);
    const r = FakeRecognition.last!;
    expect(r).toMatchObject({ lang: "hi-IN", continuous: false, interimResults: true, started: true });
    r.say("Remind Dad", false);
    r.say("Remind Dad tomorrow at 4 AM", true);
    r.end();
    expect(log.live).toEqual(["Remind Dad", "Remind Dad tomorrow at 4 AM"]);
    expect(log.errors).toEqual([]);
    expect(log.ended).toEqual(["Remind Dad tomorrow at 4 AM"]);
  });
});

describe("speech: every failure keeps progress and offers typing", () => {
  it("unsupported browser", () => {
    expect(getRecognitionCtor({})).toBeNull();
    expect(getRecognitionCtor({ webkitSpeechRecognition: FakeRecognition })).toBe(FakeRecognition);
    const { s, log } = session("en-IN", null);
    expect(s.start()).toBe(false);
    expect(log.errors).toEqual(["unsupported"]);
    expect(log.messages[0]).toMatch(/type/i);
    expect(log.ended).toEqual([""]);
  });

  it("microphone denied", () => {
    const { s, log } = session();
    s.start();
    FakeRecognition.last!.fail("not-allowed");
    expect(log.errors).toEqual(["denied"]);
    expect(log.messages[0]).toMatch(/lock icon/);
    expect(mapSpeechError("service-not-allowed")).toBe("denied");
  });

  it("Hindi unavailable suggests English or typing", () => {
    const { s, log } = session("hi-IN");
    s.start();
    FakeRecognition.last!.fail("language-not-supported");
    expect(log.errors).toEqual(["language"]);
    expect(log.messages[0]).toMatch(/Hindi.*English.*type/);
  });

  it("network error keeps the partial transcript", () => {
    const { s, log } = session();
    s.start();
    FakeRecognition.last!.say("Remind Dad tomor", false);
    FakeRecognition.last!.fail("network");
    expect(log.errors).toEqual(["network"]);
    expect(log.messages[0]).toMatch(/internet/);
    expect(log.ended).toEqual(["Remind Dad tomor"]);
  });

  it("user stops midway: the partial transcript is kept and no error is shown", () => {
    const { s, log } = session();
    s.start();
    FakeRecognition.last!.say("Remind Mum today", false);
    s.stop();
    expect(log.errors).toEqual([]);
    expect(log.ended).toEqual(["Remind Mum today"]);
  });

  it("aborting after speech keeps the text; aborting before any speech reports it", () => {
    const a = session();
    a.s.start();
    FakeRecognition.last!.say("Remind Chitra", false);
    a.s.abort();
    expect(a.log.errors).toEqual([]);
    expect(a.log.ended).toEqual(["Remind Chitra"]);

    const b = session();
    b.s.start();
    b.s.abort();
    expect(b.log.errors).toEqual(["aborted"]);
    expect(b.log.ended).toEqual([""]);
  });

  it("timeout with nothing heard (no-speech)", () => {
    const { s, log } = session();
    s.start();
    FakeRecognition.last!.fail("no-speech");
    expect(log.errors).toEqual(["no_speech"]);
    expect(log.ended).toEqual([""]);
  });

  it("no microphone, and unknown errors", () => {
    expect(mapSpeechError("audio-capture")).toBe("audio");
    expect(mapSpeechError("bad-grammar")).toBe("unknown");
  });

  it("start() throwing is reported, not thrown", () => {
    FakeRecognition.throwOnStart = true;
    const { s, log } = session();
    expect(s.start()).toBe(false);
    expect(log.errors).toEqual(["unknown"]);
    expect(log.ended).toEqual([""]);
  });

  it("onEnd fires exactly once even if the browser sends error and end", () => {
    const { s, log } = session();
    s.start();
    FakeRecognition.last!.fail("network");
    FakeRecognition.last!.end();
    s.abort();
    expect(log.ended).toHaveLength(1);
    expect(log.errors).toHaveLength(1);
  });
});
