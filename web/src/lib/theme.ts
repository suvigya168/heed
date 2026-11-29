export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

const KEY = "heed.theme";
const META = { light: "#FBF5EF", dark: "#0B0A09" } as const;

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === "light" || choice === "dark") return choice;
  return prefersDark ? "dark" : "light";
}

export function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

export function storedThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" || v === "system" ? v : "system";
  } catch {
    return "system";
  }
}

/**
 * Applies a choice to <html data-theme> and the browser UI colour, and remembers it on this device.
 * `prefersDark` lets a media-query change event pass its own value (re-querying inside the event can still return the old one).
 */
export function applyTheme(choice: ThemeChoice, prefersDark: boolean = systemPrefersDark()): ResolvedTheme {
  const resolved = resolveTheme(choice, prefersDark);
  const root = document.documentElement;
  const set = () => {
    // Colours swap instantly underneath the cross-fade: no per-element colour transitions (motion.css).
    root.classList.add("theme-switching");
    root.dataset.theme = resolved;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", META[resolved]);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
  };
  // A real switch cross-fades the page (opacity only, 200 ms; see motion.css). The first paint and
  // reduced motion switch instantly.
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const switching = root.dataset.theme !== undefined && root.dataset.theme !== resolved;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (switching && !reduce && doc.startViewTransition && document.visibilityState === "visible") doc.startViewTransition(set);
  else set();
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: still applied for this page */
  }
  return resolved;
}
