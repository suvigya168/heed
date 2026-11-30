// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import Landing, { FAQ, LOGO, NAV, SIGNUP_PATH } from "../src/screens/Landing";
import { ACK_AT, LISTEN_AT, STORY, timedBeats } from "../src/landing/Story";
import { scrubProgress } from "../src/landing/scrub";
import { en } from "../src/i18n/en";
import { I18nProvider } from "../src/i18n";

const WEB = path.join(__dirname, "..");
/** The em dash, built from its code so this file never contains one. */
const EM_DASH = String.fromCharCode(0x2014);
const read = (p: string) => fs.readFileSync(path.join(WEB, p), "utf8");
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
  const l = useLocation();
  return <span data-testid="where">{l.pathname}</span>;
}

function renderLanding() {
  return render(
    <I18nProvider accountLang={null}>
      <MemoryRouter initialEntries={["/"]}>
        <Landing />
        <Where />
      </MemoryRouter>
    </I18nProvider>,
  );
}

/** Lets a requestAnimationFrame callback run. */
const frame = () => act(() => new Promise((r) => setTimeout(r, 40)));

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
    const h1 = await screen.findByRole("heading", { level: 1 });
    expect(h1.textContent).toContain(en["landing.hero.line1"]);
    expect(h1.textContent).toContain(en["landing.hero.line2"]);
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
    expect(document.querySelector(".landing")).toBeNull();
  });
});

describe("every nav link, button and FAQ row does something", () => {
  it("the nav has the five links in order, and every in-page link points at a section that exists", () => {
    const { container } = renderLanding();
    const nav = screen.getAllByRole("navigation")[0];
    const labels = [...nav.querySelectorAll(".nav-links a")].map((a) => a.textContent);
    expect(labels).toEqual(NAV.map((n) => en[n.key]));
    const hashLinks = [...container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
    expect(hashLinks.length).toBeGreaterThanOrEqual(NAV.length * 3 + 2); // nav, mobile menu, footer, logos, See how
    for (const a of hashLinks) expect(document.getElementById(a.getAttribute("href")!.slice(1)), a.textContent ?? "").not.toBeNull();
  });

  it("each nav link scrolls to its section", async () => {
    renderLanding();
    const nav = screen.getAllByRole("navigation")[0];
    for (const n of NAV) {
      (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mockClear();
      fireEvent.click(within(nav).getAllByText(en[n.key])[0]);
      await frame();
      expect(Element.prototype.scrollIntoView, n.id).toHaveBeenCalledTimes(1);
      const target = (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts[0] as HTMLElement;
      expect(target.id).toBe(n.target);
    }
  });

  it("For families and For clinics and shops open the FAQ on their tab", async () => {
    renderLanding();
    const nav = screen.getAllByRole("navigation")[0];
    const selected = () => screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")!.textContent;
    fireEvent.click(within(nav).getAllByText(en["landing.nav.clinics"])[0]);
    await frame();
    expect(selected()).toBe(en["landing.nav.clinics"]);
    fireEvent.click(within(nav).getAllByText(en["landing.nav.families"])[0]);
    await frame();
    expect(selected()).toBe(en["landing.nav.families"]);
  });

  it("See how it works scrolls to the story", async () => {
    renderLanding();
    fireEvent.click(screen.getByText(en["landing.seeHow"]));
    await frame();
    expect((Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts.at(-1)).toBe(document.getElementById("how"));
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

  it("the mobile menu button opens and closes the menu", () => {
    renderLanding();
    const btn = screen.getByRole("button", { name: en["landing.menu.open"] });
    const menu = document.getElementById(btn.getAttribute("aria-controls")!)!;
    expect(menu.hidden).toBe(true);
    fireEvent.click(btn);
    expect(menu.hidden).toBe(false);
    expect(btn.getAttribute("aria-label")).toBe(en["landing.menu.close"]);
    expect([...menu.querySelectorAll("a")].map((a) => a.textContent)).toEqual(NAV.map((n) => en[n.key]));
    fireEvent.click(menu.querySelector("a")!); // picking a link closes it
    expect(menu.hidden).toBe(true);
  });

  it("the FAQ tabs switch, and every row on both tabs opens and closes", () => {
    renderLanding();
    expect(FAQ.families).toHaveLength(3);
    expect(FAQ.clinics).toHaveLength(3);
    for (const tab of ["families", "clinics"] as const) {
      fireEvent.click(screen.getByRole("tab", { name: en[tab === "families" ? "landing.nav.families" : "landing.nav.clinics"] }));
      const panel = document.getElementById(`faq-panel-${tab}`)!;
      expect(panel.hidden).toBe(false);
      for (const [q, a] of FAQ[tab]) {
        const btn = within(panel).getByRole("button", { name: en[q] });
        const answer = document.getElementById(btn.getAttribute("aria-controls")!)!;
        expect(answer.hidden).toBe(true);
        fireEvent.click(btn);
        expect(btn.getAttribute("aria-expanded")).toBe("true");
        expect(answer.hidden).toBe(false);
        expect(answer.textContent).toContain(en[a]);
        fireEvent.click(btn);
        expect(answer.hidden).toBe(true);
      }
    }
    expect(read("src/landing/landing.css")).toMatch(/\.faq-q\[aria-expanded="true"\] \.faq-icon\s*\{\s*transform: rotate\(45deg\)/);
  });
});

describe("the logo", () => {
  it("is the supplied file in the nav and the footer, never retyped", () => {
    const { container } = renderLanding();
    const navImg = container.querySelector(".nav-pill img.logo-mark")!;
    expect(navImg.getAttribute("src")).toBe(LOGO.onDark);
    const footerSrcs = [...container.querySelectorAll(".footer img.logo-mark")].map((i) => i.getAttribute("src"));
    expect(footerSrcs).toEqual([LOGO.onLight, LOGO.onDark]);
    // no element spells the wordmark out as text
    const texts = [...container.querySelectorAll("*")].filter((e) => e.children.length === 0).map((e) => e.textContent?.trim().toLowerCase());
    expect(texts.filter((x) => x === "heed" || x === "heed.")).toEqual([]);
    expect(read("src/screens/Landing.tsx")).not.toMatch(/>\s*heed\s*</);
  });

  it("the files ship unchanged, and the dark version differs only in the letter fill", () => {
    const source = fs.readFileSync(path.join(WEB, "..", "design", "logo", "heed-wordmark.svg"), "utf8");
    const dark = fs.readFileSync(path.join(WEB, "..", "design", "logo", "heed-wordmark-dark.svg"), "utf8");
    expect(read("public" + LOGO.onDark)).toBe(source);
    expect(read("public" + LOGO.onLight)).toBe(dark);
    expect(dark).toBe(source.replace('fill="#F3EDE6"', 'fill="#0E0E0E"'));
    expect(dark).toContain('fill="#F07819"');
    expect(read("index.html")).toContain(`rel="icon" type="image/svg+xml" href="${LOGO.onLight}"`);
  });
});

describe("the scroll story", () => {
  it("seven captions cover the whole track in order", () => {
    expect(STORY).toHaveLength(7);
    expect(STORY[0].from).toBe(0);
    expect(STORY.at(-1)!.to).toBe(1);
    for (let i = 1; i < STORY.length; i++) expect(STORY[i].from).toBe(STORY[i - 1].to);
  });

  it("the timed beats switch on at 0.60 and 0.72, and off again below, so they can replay", () => {
    expect(LISTEN_AT).toBe(0.6);
    expect(ACK_AT).toBe(0.72);
    expect(timedBeats(0.59)).toEqual({ listen: false, ack: false });
    expect(timedBeats(0.6)).toEqual({ listen: true, ack: false });
    expect(timedBeats(0.8)).toEqual({ listen: true, ack: true });
    expect(timedBeats(0.65)).toEqual({ listen: true, ack: false }); // scrolled back past Acknowledge
  });

  it("the track is 700vh with a sticky stage, and the tilt never passes 20 degrees", () => {
    const css = read("src/landing/story.css");
    expect(css).toMatch(/\.story-track \{[^}]*height: 700vh/);
    expect(css).toMatch(/\.story-stage \{[^}]*position: sticky/);
    const tilts = [...css.matchAll(/rotateY\(calc\(\(1 - var\(--\w+\)\) \* (-?\d+)deg/g)].map((m) => Math.abs(Number(m[1])));
    expect(tilts.length).toBe(2);
    for (const t of tilts) expect(t).toBeLessThanOrEqual(20);
    expect(css).toMatch(/scale\(calc\(0\.88 \* \(0\.72 \+ 0\.28 \* var\(--ze\)\)\)\)/); // phone 1 zooms 0.72 to 1
  });

  it("only transform, opacity, clip-path and stroke-dashoffset are animated", () => {
    for (const f of ["src/landing/story.css", "src/landing/landing-motion.css"]) {
      const css = read(f);
      for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)) {
        const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
        for (const p of props) expect(["transform", "opacity", "clip-path", "stroke-dashoffset", "--p"], `${f}: ${p}`).toContain(p);
      }
    }
  });
});

describe("reduced motion", () => {
  it("nothing is scrubbed or timed, and every story step is present in order with its end state", () => {
    reduced = true;
    const { container } = renderLanding();
    const root = container.querySelector(".landing")!;
    expect(root.classList.contains("sdt-native")).toBe(false);
    expect(root.classList.contains("sdt-js")).toBe(false);
    expect(container.querySelector(".run-listen, .run-ack")).toBeNull();
    const ids = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    expect(ids).toEqual(["product", "how", "points", "faq"]);
    const steps = [...container.querySelectorAll(".story-step")];
    expect(steps.map((s) => s.querySelector("h3")!.textContent)).toEqual(STORY.map((s) => en[s.title]));
    for (const s of steps) expect(s.querySelector(".story-still")!.children.length).toBe(1);
  });

  it("the CSS hides the stage, shows each end state, and keeps all section motion behind no-preference", () => {
    const story = read("src/landing/story.css");
    const block = story.slice(story.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/\.story-track\s*\{\s*display:\s*none/);
    expect(block).toMatch(/\.story-still\s*\{\s*display:\s*block/);
    const motion = read("src/landing/landing-motion.css");
    const gate = motion.indexOf("@media (prefers-reduced-motion: no-preference)");
    for (const sel of [".rise-word {\n    animation", ".draw-in", ".hero-drift-line", ".band-phone-a", ".point {"]) expect(motion.indexOf(sel), sel).toBeGreaterThan(gate);
  });
});

describe("copy", () => {
  const langs = fs.readdirSync(path.join(WEB, "src", "i18n")).filter((f) => /^[a-z]{2}\.ts$/.test(f));
  it("no em dashes in any language file or the landing sources", () => {
    for (const f of langs) expect(read(`src/i18n/${f}`).includes(EM_DASH), f).toBe(false);
    for (const f of ["src/screens/Landing.tsx", "src/landing/Story.tsx", "src/landing/parts.tsx", "src/landing/landing.css", "src/landing/story.css", "src/landing/landing-motion.css"]) expect(read(f).includes(EM_DASH), f).toBe(false);
  });
  it("every landing string exists in all 11 languages", () => {
    const keys = Object.keys(en).filter((k) => k.startsWith("landing."));
    for (const f of langs) for (const k of keys) expect(read(`src/i18n/${f}`).includes(`"${k}":`), `${f} ${k}`).toBe(true);
  });
  it("makes no claim about closed-browser delivery, guaranteed notifications, real SMS or business accounts", () => {
    const text = Object.entries(en)
      .filter(([k]) => k.startsWith("landing."))
      .map(([, v]) => v)
      .join(" ");
    expect(text).not.toMatch(/SMS|business|Android/i);
    expect(text.match(/guarantee\w*/gi) ?? []).toEqual(["guaranteed"]);
    expect(en["landing.faq.a2"]).toContain("not guaranteed");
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
  it("contain: runs while the 700vh story track scrolls through", () => {
    expect(scrubProgress("contain", 0, 7 * vh, vh)).toBe(0);
    expect(scrubProgress("contain", -3 * vh, 7 * vh, vh)).toBeCloseTo(0.5);
    expect(scrubProgress("contain", -6 * vh, 7 * vh, vh)).toBe(1);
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
  const index = read("src/index.css");
  const landing = read("src/landing/landing.css");
  const tok = (src: string, name: string, from = 0) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(src.slice(from))![1];
  const darkAt = index.indexOf(':root[data-theme="dark"]');
  for (const [theme, at] of [["light", 0], ["dark", darkAt]] as const) {
    const paper = tok(index, "paper", at);
    it(`${theme}: text on the ivory page`, () => {
      expect(ratio(tok(index, "ink", at), paper)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(tok(index, "muted", at), paper)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: the orange Get started button, and its hover`, () => {
      expect(ratio(tok(index, "on-accent", at), tok(index, "accent", at))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(tok(index, "on-accent", at), tok(index, "orange-ink"))).toBeGreaterThanOrEqual(4.5); // hover uses the light orange-ink
    });
    it(`${theme}: orange accents (full stops, underlines) as graphics`, () => {
      expect(ratio(tok(index, "orange", at), paper)).toBeGreaterThanOrEqual(3);
    });
  }
  it("the charcoal nav and band: text, links and accents", () => {
    const charcoal = tok(landing, "landing-charcoal");
    expect(ratio(tok(landing, "landing-cream"), charcoal)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok(landing, "landing-cream-muted"), charcoal)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok(index, "orange"), charcoal)).toBeGreaterThanOrEqual(3);
    expect(ratio(tok(index, "on-accent"), tok(index, "accent"))).toBeGreaterThanOrEqual(4.5); // Get started on the charcoal nav
  });
  it("uses only the app's palette: every landing colour value is one of the app's token values", () => {
    const appValues = new Set([...index.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0].toLowerCase()));
    const ownValues = [...landing.slice(landing.indexOf(":root"), landing.indexOf("}", landing.indexOf(":root"))).matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0].toLowerCase());
    for (const v of ownValues) expect(appValues.has(v), v).toBe(true);
  });
});
