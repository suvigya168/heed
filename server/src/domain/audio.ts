/**
 * Audio rules for recorded reminders (SPEC section 11). The file is stored
 * exactly as uploaded; these checks only decide whether to accept it.
 */
export const MIN_DURATION_MS = 1_000;
export const MAX_DURATION_MS = 120_000;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

type Container = "webm" | "ogg" | "mp4" | "wav" | "mpeg";

const BASE_TYPES: Record<string, { container: Container; ext: string }> = {
  "audio/webm": { container: "webm", ext: "webm" },
  "video/webm": { container: "webm", ext: "webm" }, // some browsers label audio-only WebM this way
  "audio/ogg": { container: "ogg", ext: "ogg" },
  "audio/mp4": { container: "mp4", ext: "m4a" },
  "audio/x-m4a": { container: "mp4", ext: "m4a" },
  "audio/aac": { container: "mp4", ext: "m4a" },
  "audio/mpeg": { container: "mpeg", ext: "mp3" },
  "audio/wav": { container: "wav", ext: "wav" },
  "audio/wave": { container: "wav", ext: "wav" },
  "audio/x-wav": { container: "wav", ext: "wav" },
};

/** Accepts e.g. "audio/webm;codecs=opus". Returns the normalised full type, or null. */
export function normaliseMime(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 100) return null;
  const mime = input.trim().toLowerCase().replace(/\s+/g, "");
  if (!/^[a-z]+\/[a-z0-9.+-]+(;[a-z0-9.=,"+-]+)*$/.test(mime)) return null;
  return BASE_TYPES[mime.split(";")[0]] ? mime : null;
}

export function extensionFor(mime: string): string {
  return BASE_TYPES[mime.split(";")[0]]?.ext ?? "bin";
}

/** Identifies the container from the file's first bytes. */
export function sniffContainer(head: Buffer): Container | null {
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return "webm";
  if (head.subarray(0, 4).toString("latin1") === "OggS") return "ogg";
  if (head.length >= 8 && head.subarray(4, 8).toString("latin1") === "ftyp") return "mp4";
  if (head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WAVE") return "wav";
  if (head.subarray(0, 3).toString("latin1") === "ID3") return "mpeg";
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) return "mpeg";
  // Raw ADTS AAC (some Safari versions)
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xf6) === 0xf0) return "mp4";
  return null;
}

/** The declared type must match what the bytes actually are. */
export function contentMatchesMime(head: Buffer, mime: string): boolean {
  const expected = BASE_TYPES[mime.split(";")[0]]?.container;
  const actual = sniffContainer(head);
  if (!expected || !actual) return false;
  if (mime.startsWith("audio/aac")) return actual === "mp4";
  return expected === actual;
}

export function validDuration(ms: number): boolean {
  return Number.isInteger(ms) && ms >= MIN_DURATION_MS && ms <= MAX_DURATION_MS;
}
