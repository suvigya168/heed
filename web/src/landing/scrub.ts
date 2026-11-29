import { useEffect, type RefObject } from "react";

/**
 * Scroll-scrubbed progress.
 *
 * Every element with `data-scrub="<range>"` gets a CSS number `--p` from 0 to 1,
 * and the CSS reads it (see landing-motion.css). Two paths, same numbers:
 *  - Native: where `animation-timeline: view()` works, CSS animates the
 *    registered `--p` itself (class `sdt-native` on the landing root).
 *  - Fallback: one passive scroll listener, throttled to one requestAnimationFrame,
 *    writes `--p` inline using the formulas below, which mirror the CSS
 *    `animation-range` of each kind.
 * With prefers-reduced-motion nothing runs; the CSS shows the end states.
 */
export type ScrubRange = "cover" | "enter" | "contain" | "exit-crossing";

const clamp01 = (n: number) => (n <= 0 ? 0 : n > 1 ? 1 : n);

/** Progress for an element whose box is `top`/`height`, in a viewport `vh` tall. Pure, so it is unit-tested. */
export function scrubProgress(range: ScrubRange, top: number, height: number, vh: number): number {
  switch (range) {
    case "cover": // cover 0% → cover 100%
      return clamp01((vh - top) / (vh + height));
    case "enter": // entry 0% → cover 50%
      return clamp01((vh - top) / ((vh + height) / 2));
    case "contain": // contain 0% → contain 100% (a section taller than the viewport)
      return height > vh ? clamp01(-top / (height - vh)) : clamp01((vh - top - height) / (vh - height || 1));
    case "exit-crossing": // exit-crossing 0% → 100%
      return clamp01(-top / height);
  }
}

export function supportsNativeScrub(): boolean {
  return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("animation-timeline: view()") && CSS.supports("animation-range: entry 0% cover 50%");
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function useScrub(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || prefersReducedMotion()) return;
    if (supportsNativeScrub()) {
      el.classList.add("sdt-native");
      return () => el.classList.remove("sdt-native");
    }
    el.classList.add("sdt-js");
    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      for (const node of el.querySelectorAll<HTMLElement>("[data-scrub]")) {
        const r = node.getBoundingClientRect();
        const p = scrubProgress(node.dataset.scrub as ScrubRange, r.top, r.height, vh);
        node.style.setProperty("--p", p.toFixed(4));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      el.classList.remove("sdt-js");
    };
  }, [root]);
}
