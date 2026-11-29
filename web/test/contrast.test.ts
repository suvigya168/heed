import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Reads the colour tokens straight from index.css, so the test checks what actually ships. */
const css = fs.readFileSync(path.join(__dirname, "..", "src", "index.css"), "utf8");

function block(selector: RegExp): Record<string, string> {
  const m = selector.exec(css);
  if (!m) throw new Error(`block not found: ${selector}`);
  const body = css.slice(m.index + m[0].length, css.indexOf("}", m.index));
  const vars: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[name] = value;
  return vars;
}

const light = block(/:root\s*\{/);
const dark = { ...light, ...block(/:root\[data-theme="dark"\]\s*\{/) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const WHITE = "#ffffff";
const BLACK = "#000000";
type Pair = [fg: string, bg: string, min: number, what: string];

/** `top` laid over `base` at `alpha` (the hover tints in motion.css). */
function mix(top: string, base: string, alpha: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map((i) => Math.round(ch(top, i) * alpha + ch(base, i) * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}
/** Must match the hover tints in motion.css: dark fills with white text darken; ink and card fills tint with their own text colour. */
const HOVER_DARKEN = 0.12;
const HOVER_TINT = 0.1;

/** Text needs 4.5:1 (WCAG AA). Icons and button shapes need 3:1. */
function pairs(t: Record<string, string>): Pair[] {
  const chips = ["scheduled", "delivered", "played", "heeded", "missed", "interrupted", "ignored"].map(
    (s): Pair => [t[`chip-${s}-fg`], t[`chip-${s}-bg`], 4.5, `${s} chip`],
  );
  return [
    [t.ink, t.paper, 4.5, "body text on page"],
    [t.ink, t.surface, 4.5, "text on cards"],
    [t.ink, t.peach, 4.5, "text on peach notes"],
    [t.muted, t.paper, 4.5, "secondary text on page"],
    [t.muted, t.surface, 4.5, "secondary text on cards"],
    [t.paper, t.ink, 4.5, "primary button (dark fill)"],
    [t["on-accent"], t.accent, 4.5, "selected tabs, badges, step numbers"],
    [WHITE, t.success, 4.5, "Heeded button"],
    [t["on-danger"], t.danger, 4.5, "Delete / Remove button"],
    [t["orange-ink"], t.surface, 4.5, "orange text on cards"],
    [t["orange-ink"], t.paper, 4.5, "orange text on page"],
    [t["orange-ink"], t.peach, 4.5, "orange text on peach (selected chips)"],
    [t["sage-ink"], t.surface, 4.5, "green text on cards"],
    [t["sage-ink"], t.paper, 4.5, "green text on page"],
    [t["danger-ink"], t["danger-bg"], 4.5, "error messages"],
    [t["danger-ink"], t.surface, 4.5, "red text buttons"],
    [WHITE, t.orange, 3, "white icon on orange round buttons (mic, play, accept)"],
    [t.orange, t.paper, 3, "orange icons on page"],
    [t.orange, t.surface, 3, "orange icons on cards"],
    [t.info, t.surface, 3, "Delivered timeline dot"],
    [t.focus, t.paper, 3, "keyboard focus ring on page"],
    [t.focus, t.surface, 3, "keyboard focus ring on cards"],
    [t["icon-quiet"], t.paper, 3, "decorative icons on page"],
    [t["icon-quiet"], t.surface, 3, "decorative icons on cards"],
    [t.paper, mix(t.paper, t.ink, HOVER_TINT), 4.5, "primary button, hovered"],
    [t["on-accent"], mix(BLACK, t.accent, HOVER_DARKEN), 4.5, "orange button, hovered"],
    [WHITE, mix(BLACK, t.success, HOVER_DARKEN), 4.5, "Heeded button, hovered"],
    [t["on-danger"], mix(BLACK, t.danger, HOVER_DARKEN), 4.5, "Delete button, hovered"],
    [t.ink, mix(t.ink, t.surface, HOVER_TINT), 4.5, "outline button, hovered"],
    ...chips,
  ];
}

describe.each([
  ["light", light],
  ["dark", dark],
])("%s mode contrast", (_mode, tokens) => {
  it.each(pairs(tokens).map((p) => [p[3], p] as const))("%s", (_what, [fg, bg, min]) => {
    expect(fg, "missing token").toMatch(/^#/);
    expect(bg, "missing token").toMatch(/^#/);
    expect(Number(contrast(fg, bg).toFixed(2))).toBeGreaterThanOrEqual(min);
  });
});

it("every token defined in light mode is also defined for dark mode", () => {
  const darkOnly = block(/:root\[data-theme="dark"\]\s*\{/);
  expect(Object.keys(light).filter((k) => !(k in darkOnly))).toEqual([]);
});
