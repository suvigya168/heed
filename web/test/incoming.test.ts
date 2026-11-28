import { describe, expect, it } from "vitest";
import { matchAck } from "../src/lib/ack";
import { formatRing, ringRemainingMs, serverNowFrom } from "../src/lib/ring";
import { vibratePattern } from "../src/lib/ringtone";

describe("voice acknowledgement words", () => {
  it.each([
    ["Heeded", "heeded"],
    ["heed", "heed"],
    ["Okay.", "okay"],
    ["OK", "ok"],
    ["o.k.", "ok"],
    ["done", "done"],
    ["Got it!", "got it"],
    ["haan", "haan"],
    ["haan theek hai", "haan"],
    ["theek hai", "theek hai"],
    ["thik hai", "thik hai"],
    ["ho gaya", "ho gaya"],
    ["yes heeded thanks", "heeded"],
    ["हाँ", "हाँ"],
    ["ठीक है", "ठीक है"],
    ["हो गया", "हो गया"],
    ["ओके", "ओके"],
    ["हीडेड", "हीडेड"],
  ])("%s -> %s", (said, phrase) => {
    expect(matchAck(said)).toBe(phrase);
  });

  it.each(["", "book a cab", "hello", "not done", "don't heed", "nahi ho gaya", "nahi", "abandoned", "token", "donkey", "नहीं हो गया", "done nahi"])(
    "%j is not an acknowledgement",
    (said) => {
      expect(matchAck(said)).toBeNull();
    },
  );
});

describe("ring countdown", () => {
  const T = 1_000_000;
  it("counts 45 s down from the server's shownAt", () => {
    expect(ringRemainingMs(T, 45_000, T)).toBe(45_000);
    expect(ringRemainingMs(T, 45_000, T + 800)).toBe(44_200);
    expect(ringRemainingMs(T, 45_000, T + 45_000)).toBe(0);
    expect(ringRemainingMs(T, 45_000, T + 60_000)).toBe(0); // never negative: time is up -> Missed
  });

  it("has the full time before the screen is shown", () => {
    expect(ringRemainingMs(null, 45_000, T)).toBe(45_000);
  });

  it("resumes after a refresh using the server clock, even if the local clock is wrong", () => {
    // Local clock is 10 minutes fast. The server said serverNow = T + 20 s when the page reloaded.
    const localNow = T + 20_000 + 600_000;
    const offset = localNow - (T + 20_000);
    expect(serverNowFrom(localNow, offset)).toBe(T + 20_000);
    expect(ringRemainingMs(T, 45_000, serverNowFrom(localNow, offset))).toBe(25_000);
  });

  it("formats like the design (00:45) and never shows 00:00 while time is left", () => {
    expect(formatRing(45_000)).toBe("00:45");
    expect(formatRing(44_200)).toBe("00:45");
    expect(formatRing(100)).toBe("00:01");
    expect(formatRing(0)).toBe("00:00");
  });
});

describe("ringtone vibration fallback", () => {
  it("follows the ring pattern and speed", () => {
    expect(vibratePattern({ preset: "chime", pitch: 0, speed: 1, pattern: 2, volume: 1 })).toEqual([400, 200, 400, 1200]);
    expect(vibratePattern({ preset: "pulse", pitch: 0, speed: 2, pattern: 1, volume: 1 })).toEqual([200, 600]);
  });
});
