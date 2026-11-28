import { describe, expect, it } from "vitest";
import { contentMatchesMime, extensionFor, normaliseMime, sniffContainer, validDuration } from "../../src/domain/audio.js";
import { parseRange } from "../../src/routes/reminders.js";

const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
const OGG = Buffer.from("OggS\0\x02\0\0", "latin1");
const MP4 = Buffer.from("\0\0\0\x18ftypM4A ", "latin1");

describe("duration limits", () => {
  it.each([
    [999, false],
    [1000, true],
    [60_000, true],
    [120_000, true],
    [120_001, false],
    [1500.5, false],
    [Number.NaN, false],
  ])("%s ms valid = %s", (ms, ok) => {
    expect(validDuration(ms)).toBe(ok);
  });
});

describe("MIME handling", () => {
  it("keeps codec parameters and normalises case and spaces", () => {
    expect(normaliseMime("audio/webm;codecs=opus")).toBe("audio/webm;codecs=opus");
    expect(normaliseMime("Audio/WebM; codecs=opus")).toBe("audio/webm;codecs=opus");
    expect(normaliseMime("audio/mp4")).toBe("audio/mp4");
  });

  it("rejects non-audio and junk", () => {
    expect(normaliseMime("text/html")).toBeNull();
    expect(normaliseMime("application/octet-stream")).toBeNull();
    expect(normaliseMime("audio/webm<script>")).toBeNull();
    expect(normaliseMime(undefined)).toBeNull();
  });

  it("maps types to file extensions", () => {
    expect(extensionFor("audio/webm;codecs=opus")).toBe("webm");
    expect(extensionFor("audio/mp4")).toBe("m4a");
    expect(extensionFor("audio/ogg")).toBe("ogg");
  });

  it("sniffs containers and requires the bytes to match the declared type", () => {
    expect(sniffContainer(WEBM)).toBe("webm");
    expect(sniffContainer(OGG)).toBe("ogg");
    expect(sniffContainer(MP4)).toBe("mp4");
    expect(sniffContainer(Buffer.from("<html>"))).toBeNull();
    expect(contentMatchesMime(WEBM, "audio/webm;codecs=opus")).toBe(true);
    expect(contentMatchesMime(WEBM, "audio/mp4")).toBe(false); // never assume MP4
    expect(contentMatchesMime(MP4, "audio/mp4")).toBe(true);
  });
});

describe("Range parsing", () => {
  it.each([
    ["bytes=0-99", { start: 0, end: 99 }],
    ["bytes=100-", { start: 100, end: 999 }],
    ["bytes=-100", { start: 900, end: 999 }],
    ["bytes=990-2000", { start: 990, end: 999 }],
    ["bytes=-5000", { start: 0, end: 999 }],
  ])("%s", (h, expected) => {
    expect(parseRange(h, 1000)).toEqual(expected);
  });

  it("flags unsatisfiable ranges", () => {
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=50-10", 1000)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", 1000)).toBe("unsatisfiable");
  });

  it("ignores missing, malformed and multi-range headers", () => {
    expect(parseRange(undefined, 1000)).toBeNull();
    expect(parseRange("items=0-1", 1000)).toBeNull();
    expect(parseRange("bytes=0-1,5-6", 1000)).toBeNull();
  });
});
