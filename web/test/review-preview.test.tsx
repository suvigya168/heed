// @vitest-environment jsdom
import { StrictMode } from "react";
import { cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useObjectUrl } from "../src/lib/objectUrl";
import type { Recording } from "../src/lib/recorder";
import { ReviewPlayer } from "../src/screens/NewReminder";

/** Tracks blob: URLs the way the browser does: created, then dead once revoked. */
let live: Set<string>;
let made: number;
beforeEach(() => {
  live = new Set();
  made = 0;
  URL.createObjectURL = () => {
    const u = `blob:test-${++made}`;
    live.add(u);
    return u;
  };
  URL.revokeObjectURL = (u: string) => void live.delete(u);
});
afterEach(cleanup);

function recordingFromRecorder(): Recording {
  const blob = new Blob(["fake audio"], { type: "audio/webm;codecs=opus" });
  const url = URL.createObjectURL(blob); // the Recorder's own preview URL
  return { blob, url, mimeType: "audio/webm;codecs=opus", durationMs: 4200 };
}

describe("Review & Schedule preview", () => {
  it("still plays after the Recorder (step 2) unmounts and revokes its URL", () => {
    const recording = recordingFromRecorder();
    URL.revokeObjectURL(recording.url); // what the Recorder does when step 2 goes away
    expect(live.has(recording.url)).toBe(false);

    const { container, unmount } = render(<ReviewPlayer recording={recording} />);
    const audio = container.querySelector("audio")!;
    const src = audio.getAttribute("src")!;
    expect(src).not.toBe(recording.url); // never the dead recorder URL
    expect(live.has(src)).toBe(true); // a URL that is still valid while Review is shown

    unmount();
    expect(live.has(src)).toBe(false); // released when Review closes
  });
});

describe("useObjectUrl", () => {
  it("keeps one live URL per blob, swaps it when the blob changes, and frees it on unmount", () => {
    const a = new Blob(["a"]);
    const b = new Blob(["b"]);
    const { result, rerender, unmount } = renderHook(({ blob }) => useObjectUrl(blob), { initialProps: { blob: a as Blob | null }, wrapper: StrictMode });
    const first = result.current!;
    expect(live.has(first)).toBe(true);
    expect(live.size).toBe(1); // StrictMode's double effect leaves exactly one live URL

    rerender({ blob: b });
    const second = result.current!;
    expect(second).not.toBe(first);
    expect(live.has(first)).toBe(false);
    expect(live.has(second)).toBe(true);

    rerender({ blob: null });
    expect(result.current).toBeNull();
    expect(live.size).toBe(0);

    rerender({ blob: a });
    unmount();
    expect(live.size).toBe(0);
  });
});
