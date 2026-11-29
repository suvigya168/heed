import { useEffect, useRef } from "react";
import { barHeights, barsPath } from "./parts";
import { prefersReducedMotion } from "./scrub";

const N = 26;
const GAP = 7;
const H = 64;
const BASE = barHeights(N, 0.4, 0.15);

/**
 * The hero's live waveform. One SVG path, whose `d` is rewritten at most once per
 * animation frame (about 30 times a second), only while it is on screen. With
 * reduced motion it stays still.
 */
export default function LiveWave() {
  const path = useRef<SVGPathElement>(null);

  useEffect(() => {
    const el = path.current;
    if (!el || prefersReducedMotion()) return;
    let raf = 0;
    let last = 0;
    let visible = true;
    const tick = (now: number) => {
      raf = 0;
      if (!visible) return;
      if (now - last > 33) {
        last = now;
        const s = now / 1000;
        const hs = BASE.map((b, i) => Math.max(0.1, b * (0.78 + 0.22 * Math.sin(s * 1.6 + i * 0.5))));
        el.setAttribute("d", barsPath(hs, GAP, H));
      }
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    raf = requestAnimationFrame(tick);
    return () => {
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <svg viewBox={`0 0 ${N * GAP} ${H}`} width={N * GAP} height={H} aria-hidden="true" className="block">
      <path ref={path} d={barsPath(BASE, GAP, H)} stroke="var(--orange)" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}
