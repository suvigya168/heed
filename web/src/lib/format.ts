import { langInfo, t } from "../i18n";

/** 67000 -> "1:07" (digits stay Latin so timers line up in every language). */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** 120000 -> "2 min", 5400000 -> "1 h 30 min" (translated units). */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [h ? t("dur.hours", { n: h }) : "", m ? t("dur.minutes", { n: m }) : "", sec ? t("dur.seconds", { n: sec }) : ""];
  return parts.filter(Boolean).join(" ") || t("dur.seconds", { n: 0 });
}

/** Countdown like "in 8h 10m", "in 45s" (translated). */
export function countdown(ms: number): string {
  if (ms <= 0) return t("time.now");
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return t("time.inDH", { d, h });
  if (h) return t("time.inHM", { h, m });
  if (m) return t("time.inMS", { m, s: s % 60 });
  return t("time.inS", { s });
}

function dayWords(ms: number, time: string): string {
  const d = new Date(ms);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return t("time.today", { time });
  if (d.toDateString() === tomorrow.toDateString()) return t("time.tomorrow", { time });
  return t("time.other", { date: d.toLocaleDateString(langInfo().bcp47, { day: "numeric", month: "short", numberingSystem: "latn" }), time });
}

/** "Today, 4:00 pm" in the interface language. */
export function formatWhen(ms: number): string {
  return dayWords(ms, new Date(ms).toLocaleTimeString(langInfo().bcp47, { hour: "numeric", minute: "2-digit", numberingSystem: "latn" }));
}

/** Like formatWhen, with seconds: for timelines, where several events share a minute. */
export function formatWhenPrecise(ms: number): string {
  return dayWords(ms, new Date(ms).toLocaleTimeString(langInfo().bcp47, { hour: "numeric", minute: "2-digit", second: "2-digit", numberingSystem: "latn" }));
}
