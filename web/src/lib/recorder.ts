import { useCallback, useEffect, useRef, useState } from "react";

export const MIN_RECORDING_MS = 1_000;
export const MAX_RECORDING_MS = 120_000;

/**
 * Preferred formats, best first. Whatever the browser supports is used and its
 * real type is stored; MP4 is never assumed just because WebM is missing.
 */
const CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/aac",
];

/** null = MediaRecorder missing; "" = supported but let the browser choose its default. */
export function pickMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const type of CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // isTypeSupported can throw on very old engines; try the next one.
    }
  }
  return "";
}

export type RecorderErrorKind = "unsupported" | "denied" | "no_device" | "too_short" | "failed";

export interface RecorderError {
  kind: RecorderErrorKind;
  message: string;
}

export interface Recording {
  blob: Blob;
  url: string;
  mimeType: string;
  /** From the recording timer, never from blob metadata. */
  durationMs: number;
}

export type RecorderState = "idle" | "requesting" | "recording" | "recorded";

const MESSAGES: Record<RecorderErrorKind, string> = {
  unsupported:
    "This browser cannot record audio here. Use Chrome, and open Heed over HTTPS or on localhost. The rest of Heed still works.",
  denied:
    "Microphone access is blocked. Tap the lock icon in the address bar, allow Microphone, then try again. The rest of Heed still works.",
  no_device: "No microphone was found. Connect one and try again.",
  too_short: "That was too short. Record for at least 1 second.",
  failed: "Recording failed. Please try again.",
};

function err(kind: RecorderErrorKind): RecorderError {
  return { kind, message: MESSAGES[kind] };
}

/**
 * MediaRecorder wrapper. The microphone is requested only when start() is
 * called (the first record tap), and released as soon as recording stops.
 * The object URL for the preview is revoked whenever it is replaced or dropped.
 */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [error, setError] = useState<RecorderError | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAt = useRef(0);
  const stoppedDuration = useRef(0);
  const timer = useRef<number | null>(null);
  const urlRef = useRef<string | null>(null);

  const releaseMic = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const revoke = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  const stop = useCallback(() => {
    const rec = recRef.current;
    if (!rec || rec.state === "inactive") return;
    stoppedDuration.current = Math.min(Math.round(performance.now() - startedAt.current), MAX_RECORDING_MS);
    setElapsedMs(stoppedDuration.current);
    try {
      rec.stop();
    } catch {
      releaseMic();
      setState("idle");
      setError(err("failed"));
    }
  }, [releaseMic]);

  const discard = useCallback(() => {
    revoke();
    setRecording(null);
    setElapsedMs(0);
    setError(null);
    setState("idle");
  }, [revoke]);

  const start = useCallback(async () => {
    if (state === "requesting" || state === "recording") return;
    revoke();
    setRecording(null);
    setError(null);
    setElapsedMs(0);

    const mime = pickMimeType();
    if (mime === null || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(err("unsupported"));
      return;
    }

    setState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = (e as DOMException)?.name;
      setState("idle");
      setError(err(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" ? "no_device" : "failed"));
      return;
    }
    streamRef.current = stream;

    let rec: MediaRecorder;
    try {
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      releaseMic();
      setState("idle");
      setError(err("unsupported"));
      return;
    }
    recRef.current = rec;
    const chunks: Blob[] = [];
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onerror = () => {
      releaseMic();
      setState("idle");
      setError(err("failed"));
    };
    rec.onstop = () => {
      releaseMic();
      const durationMs = stoppedDuration.current;
      const type = rec.mimeType || mime || chunks[0]?.type || "";
      if (durationMs < MIN_RECORDING_MS) {
        setState("idle");
        setElapsedMs(0);
        setError(err("too_short"));
        return;
      }
      const blob = new Blob(chunks, { type });
      if (blob.size === 0 || !type) {
        setState("idle");
        setError(err("failed"));
        return;
      }
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setRecording({ blob, url, mimeType: type, durationMs });
      setState("recorded");
    };
    // If the microphone disappears mid-recording, keep what was captured.
    stream.getAudioTracks().forEach((t) => (t.onended = () => stop()));

    rec.start(1000);
    startedAt.current = performance.now();
    setState("recording");
    timer.current = window.setInterval(() => {
      const ms = performance.now() - startedAt.current;
      setElapsedMs(Math.min(ms, MAX_RECORDING_MS));
      if (ms >= MAX_RECORDING_MS) stop();
    }, 100);
  }, [state, revoke, releaseMic, stop]);

  // Release the microphone and the preview URL when the component goes away.
  useEffect(
    () => () => {
      const rec = recRef.current;
      if (rec && rec.state !== "inactive") {
        rec.onstop = null;
        try {
          rec.stop();
        } catch {
          /* already stopped */
        }
      }
      releaseMic();
      revoke();
    },
    [releaseMic, revoke],
  );

  return { state, elapsedMs, recording, error, start, stop, discard };
}
