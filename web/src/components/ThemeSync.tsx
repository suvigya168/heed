import { useEffect } from "react";
import { applyTheme, storedThemeChoice, type ThemeChoice } from "../lib/theme";
import { useAuth } from "../state/auth";

/**
 * Keeps <html data-theme> in step with the account's choice (or this
 * device's when signed out), and follows the system setting live when the
 * choice is "system".
 */
export default function ThemeSync() {
  const { user } = useAuth();
  const choice: ThemeChoice = user?.theme ?? storedThemeChoice();

  useEffect(() => {
    applyTheme(choice);
    if (choice !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => applyTheme("system", e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [choice]);

  return null;
}
