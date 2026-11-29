// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import Landing, { FAQ_KEYS, NAV, SIGNUP_PATH } from "../src/screens/Landing";
import { STORY } from "../src/landing/Story";
import { scrubProgress } from "../src/landing/scrub";
import { en } from "../src/i18n/en";
import { I18nProvider } from "../src/i18n";

let reduced = false;

beforeEach(() => {
  reduced = false;
  window.matchMedia = ((q: string) => ({
    matches: q.includes("reduce") ? reduced : false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  class Noop {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as Record<string, unknown>).IntersectionObserver = Noop;
  (globalThis as Record<string, unknown>).ResizeObserver = Noop;
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}

function renderLanding() {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={["/"]}>
        <Landing />
        <Where />
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** /api/me answers as given; every other API call stays pending, so screens just show their loading state. */
function stubApi(me: { status: number; body: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      String(url).endsWith("/api/me")
        ? Promise.resolve(new Response(JSON.stringify(me.body), { status: me.status, headers: { "Content-Type": "application/json" } }))
        : new Promise(() => {}),
    ),
  );
  vi.stubGlobal("EventSource", class { close() {} addEventListener() {} });
}

describe("routing at /", () => {
  it("shows the landing page to logged-out visitors", async () => {
    stubApi({ status: 401, body: { error: "Not signed in" } });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
        <Where />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { level: 1 })).toHaveProperty("textContent", expect.stringContaining(en["landing.hero.line1"]));
    expect(screen.getByTestId("where").textContent).toBe("/");
  });

  it("sends signed-in visitors to Home", async () => {
    stubApi({
      status: 200,
      body: { user: { id: "u1", phone: "+910000000000", name: "Test", photoUrl: null, demo: true, language: "en" }, needsProfile: false },
    });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
        <Where />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByTestId("where").textContent).toBe("/home");
    expect(screen.queryByText(en["landing.hero.line1"])).toBeNull();
  });
});

describe("landing page", () => {
  it("every in-page link points at a section that exists", () => {
    const { container } = renderLanding();
    const hashLinks = [...container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
    expect(hashLinks.length).toBeGreaterThanOrEqual(NAV.length * 2 + 2);
    for (const a of hashLinks) {
      const id = a.getAttribute("href")!.slice(1);
      expect(document.getElementById(id), `#${id}`).not.toBeNull();
    }
    for (const n of NAV) expect(document.getElementById(n.id)).not.toBeNull();
  });

  it("nav links scroll to their section", () => {
    renderLanding();
    const nav = screen.getAllByRole("navigation")[0];
    fireEvent.click(within(nav).getByText(en["landing.nav.faq"]));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("every Get started button opens the sign-up flow", () => {
    const buttons = () => screen.getAllByRole("button", { name: new RegExp(en["landing.cta"]) });
    renderLanding();
    const count = buttons().length;
    expect(count).toBe(3); // nav, hero, closing
    for (let i = 0; i < count; i++) {
      cleanup();
      renderLanding();
      fireEvent.click(buttons()[i]);
      expect(screen.getByTestId("where").textContent).toBe(SIGNUP_PATH);
    }
  });

  it("FAQ items open and close", () => {
    renderLanding();
    expect(FAQ_KEYS).toHaveLength(5);
    for (const [q, a] of FAQ_KEYS) {
      const btn = screen.getByRole("button", { name: en[q] });
      const answer = document.getElementById(btn.getAttribute("aria-controls")!)!;
      expect(btn.getAttribute("aria-expanded")).toBe("false");
      expect(answer.hidden).toBe(true);
      fireEvent.click(btn);
      expect(btn.getAttribute("aria-expanded")).toBe("true");
      expect(answer.hidden).toBe(false);
      expect(answer.textContent).toContain(en[a]);
      fireEvent.click(btn);
      expect(answer.hidden).toBe(true);
    }
  });

  it("with reduced motion, every section and story step is present in order, with no scrubbing", () => {
    reduced = true;
    const { container } = renderLanding();
    const root = container.querySelector(".landing")!;
    expect(root.classList.contains("sdt-native")).toBe(false);
    expect(root.classList.contains("sdt-js")).toBe(false);
    const ids = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    expect(ids).toEqual(["top", "product", "how", "families", "faq"]);
    const steps = [...container.querySelectorAll(".story-step")];
    expect(steps.map((s) => s.querySelector("h3")!.textContent)).toEqual(STORY.map((s) => en[s.title]));
    // each step carries its finished state for reduced motion
    for (const s of steps) expect(s.querySelector(".story-still")!.children.length).toBe(1);
  });

  it("reduced-motion CSS hides the stage and shows each step's end state", () => {
    const css = fs.readFileSync(path.join(__dirname, "..", "src", "landing", "story.css"), "utf8");
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/\.story-stage\s*\{\s*display:\s*none/);
    expect(block).toMatch(/\.story-still\s*\{\s*display:\s*block/);
    const motion = fs.readFileSync(path.join(__dirname, "..", "src", "landing", "landing-motion.css"), "utf8");
    // section motion only exists inside the no-preference block
    expect(motion.indexOf(".band-phone-a")).toBeGreaterThan(motion.indexOf("@media (prefers-reduced-motion: no-preference)"));
  });

  it("new landing text has no em dashes", () => {
    const bad = Object.entries(en).filter(([k, v]) => k.startsWith("landing.") && v.includes("—"));
    expect(bad).toEqual([]);
  });
});

describe("scroll progress formulas (the JS fallback mirrors the CSS animation-range)", () => {
  const vh = 800;
  it("cover: 0 when the top enters, 1 when the bottom leaves", () => {
    expect(scrubProgress("cover", vh, 400, vh)).toBe(0);
    expect(scrubProgress("cover", -400, 400, vh)).toBe(1);
    expect(scrubProgress("cover", 200, 400, vh)).toBeCloseTo(0.5);
  });
  it("enter: reaches 1 at the middle of the cover range", () => {
    expect(scrubProgress("enter", vh, 400, vh)).toBe(0);
    expect(scrubProgress("enter", vh - 600, 400, vh)).toBe(1);
  });
  it("contain: runs while a tall section scrolls through", () => {
    expect(scrubProgress("contain", 0, 4000, vh)).toBe(0);
    expect(scrubProgress("contain", -1600, 4000, vh)).toBeCloseTo(0.5);
    expect(scrubProgress("contain", -3200, 4000, vh)).toBe(1);
  });
  it("exit-crossing: from top at the viewport top to bottom at the viewport top", () => {
    expect(scrubProgress("exit-crossing", 0, 900, vh)).toBe(0);
    expect(scrubProgress("exit-crossing", -450, 900, vh)).toBeCloseTo(0.5);
    expect(scrubProgress("exit-crossing", -2000, 900, vh)).toBe(1);
  });
});

/* WCAG AA contrast for the landing colours, read from the CSS that ships. */
function lum(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
describe("landing contrast (WCAG AA)", () => {
  const index = fs.readFileSync(path.join(__dirname, "..", "src", "index.css"), "utf8");
  const landing = fs.readFileSync(path.join(__dirname, "..", "src", "landing", "landing.css"), "utf8");
  const tok = (src: string, name: string, from = 0) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(src.slice(from))![1];
  const darkAt = index.indexOf(':root[data-theme="dark"]');
  for (const [theme, at] of [["light", 0], ["dark", darkAt]] as const) {
    const paper = tok(index, "paper", at);
    const ink = tok(index, "ink", at);
    const muted = tok(index, "muted", at);
    const orangeInk = tok(index, "orange-ink", at);
    const accent = tok(index, "accent", at);
    const onAccent = tok(index, "on-accent", at);
    const orange = tok(index, "orange", at);
    it(`${theme}: text on the ivory page`, () => {
      expect(ratio(ink, paper)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(muted, paper)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(orangeInk, paper)).toBeGreaterThanOrEqual(4.5); // step numbers
    });
    it(`${theme}: the orange Get started button`, () => {
      expect(ratio(onAccent, accent)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: orange accents (full stop, underlines) as graphics`, () => {
      expect(ratio(orange, paper)).toBeGreaterThanOrEqual(3);
    });
  }
  it("charcoal band text and accents", () => {
    const band = tok(landing, "band");
    const bandInk = tok(landing, "band-ink");
    const bandMuted = tok(landing, "band-muted");
    expect(ratio(bandInk, band)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(bandMuted, band)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok(index, "orange"), band)).toBeGreaterThanOrEqual(3);
  });
});
