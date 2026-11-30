import type { CSSProperties, ReactNode, Ref } from "react";
import { Check, Mic, MoreVertical, Phone as PhoneIcon, Play, User, X, ChevronLeft } from "lucide-react";
import { t } from "../i18n";

/** The logo files, used exactly as supplied (never retyped). Cream letters for charcoal, charcoal letters for ivory. */
export const LOGO = { onDark: "/logo/heed-wordmark.svg", onLight: "/logo/heed-wordmark-dark.svg" } as const;

/** The wordmark as an image. On a charcoal surface it is always the cream file; on the page it follows the theme. */
export function Logo({ on, className = "" }: { on: "charcoal" | "paper"; className?: string }) {
  if (on === "charcoal") return <img className={`logo-mark ${className}`} src={LOGO.onDark} alt="Heed" width={108} height={56} />;
  return (
    <>
      <img className={`logo-mark logo-light-only ${className}`} src={LOGO.onLight} alt="Heed" width={108} height={56} />
      <img className={`logo-mark logo-dark-only ${className}`} src={LOGO.onDark} alt="" aria-hidden="true" width={108} height={56} />
    </>
  );
}

/** Bar heights for a waveform, deterministic so server and client agree and nothing jumps. */
export function barHeights(n: number, seed = 0, min = 0.12): number[] {
  return Array.from({ length: n }, (_, i) => {
    const v = Math.abs(Math.sin(i * 0.61 + seed) * Math.cos(i * 0.23 + seed * 0.5));
    return min + (1 - min) * v;
  });
}

/** One SVG path of vertical bars (a single element, cheap to update once per frame). */
export function barsPath(heights: number[], gap: number, h: number): string {
  return heights
    .map((v, i) => {
      const x = i * gap + gap / 2;
      const half = (v * h) / 2;
      return `M${x.toFixed(1)} ${(h / 2 - half).toFixed(1)}V${(h / 2 + half).toFixed(1)}`;
    })
    .join("");
}

/** Static waveform: the first `played` share in ink, the rest muted. */
export function Waveform({
  n = 28,
  seed = 0,
  played = 0,
  height = 40,
  gap = 6,
  stroke = 3,
  className,
  style,
}: {
  n?: number;
  seed?: number;
  played?: number;
  height?: number;
  gap?: number;
  stroke?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const hs = barHeights(n, seed);
  const cut = Math.round(n * played);
  return (
    <svg viewBox={`0 0 ${n * gap} ${height}`} width={n * gap} height={height} className={className} style={style} aria-hidden="true">
      <path d={barsPath(hs.slice(0, cut), gap, height)} stroke="var(--ink)" strokeWidth={stroke} strokeLinecap="round" />
      <path
        d={barsPath(hs.slice(cut), gap, height)}
        transform={`translate(${cut * gap} 0)`}
        stroke="color-mix(in srgb, var(--ink) 28%, transparent)"
        strokeWidth={stroke}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A phone mockup frame. Its contents are the app's own screens, drawn with the app's tokens. */
export function Phone({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`phone ${className ?? ""}`} style={style} aria-hidden="true">
      <div className="phone-screen">
        <span className="phone-notch" />
        <div className="flex items-center justify-between px-6 pt-3.5 text-[11px] font-semibold" dir="ltr">
          <span>4:00</span>
          <span className="flex gap-1">
            <span className="h-2 w-3 rounded-sm bg-current opacity-70" />
            <span className="h-2 w-4 rounded-sm bg-current" />
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

/** The incoming screen, as the recipient sees it. */
export function IncomingScreen({ className = "", actionsClass = "", acceptClass = "" }: { className?: string; actionsClass?: string; acceptClass?: string }) {
  return (
    <div className={`absolute inset-0 flex flex-col items-center px-5 pb-7 pt-14 ${className}`}>
      <span className="in-part in-1 flex h-20 w-20 items-center justify-center rounded-full border border-line bg-surface text-charcoal">
        <User className="h-9 w-9" strokeWidth={1.4} />
      </span>
      <p className="in-part in-2 mt-4 text-xl font-semibold">{t("landing.demo.name")}</p>
      <p className="in-part in-2 mt-0.5 text-xs text-muted">{t("landing.demo.scheduledVoice")}</p>
      <p className="in-part in-3 mt-4 rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-semibold">{t("landing.demo.title")}</p>
      <p className="in-part in-3 mt-4 flex items-center gap-2 text-xs text-muted">
        <Waveform n={6} gap={4} height={14} stroke={2} seed={2} />
        <span dir="auto">{t("landing.demo.message", { time: "1:07" })}</span>
      </p>
      <div className={`mt-auto flex w-full justify-around ${actionsClass}`}>
        <span className="flex flex-col items-center gap-2 text-xs text-muted">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface text-charcoal">
            <X className="h-6 w-6" strokeWidth={1.6} />
          </span>
          {t("landing.demo.notNow")}
        </span>
        <span className={`flex flex-col items-center gap-2 text-xs ${acceptClass}`}>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white">
            <PhoneIcon className="h-6 w-6" strokeWidth={1.8} />
          </span>
          {t("landing.demo.accept")}
        </span>
      </div>
    </div>
  );
}

/** The playback screen with the Heeded button. `played` is the share of the waveform already heard. */
export function PlaybackScreen({
  className = "",
  played = 1,
  time = "1:07",
  live = false,
  timeRef,
}: {
  className?: string;
  played?: number;
  time?: string;
  /** Story mode: the played layer and the progress bar are revealed by the timed `run-listen` animation. */
  live?: boolean;
  timeRef?: Ref<HTMLSpanElement>;
}) {
  return (
    <div className={`absolute inset-0 flex flex-col px-5 pb-7 pt-12 ${className}`}>
      <div className="flex items-center gap-2.5">
        <ChevronLeft className="h-5 w-5 rtl:rotate-180" strokeWidth={1.6} />
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-charcoal">
          <User className="h-4 w-4" strokeWidth={1.6} />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-sm font-semibold">{t("landing.demo.name")}</span>
          <span className="block text-[11px] text-muted">{t("new.defaultTitle")}</span>
        </span>
        <MoreVertical className="h-4 w-4 text-muted" />
      </div>
      <p className="mt-6 self-center rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-semibold">{t("landing.demo.title")}</p>
      <div className="relative mt-6 flex justify-center" dir="ltr">
        <Waveform n={30} gap={6.4} height={44} stroke={3} played={live ? 0 : played} seed={1} />
        {live && <Waveform n={30} gap={6.4} height={44} stroke={3} played={1} seed={1} className="st-wave-top absolute top-0" />}
      </div>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-line" dir="ltr">
        <div className={`h-full origin-left rounded-full bg-charcoal ${live ? "st-bar" : ""}`} style={live ? undefined : { transform: `scaleX(${played})` }} />
      </div>
      <p className="mt-1.5 text-end text-[11px] text-muted" dir="ltr">
        <span ref={timeRef}>{time}</span> / 1:07
      </p>
      <p className="mt-5 flex items-center gap-2 rounded-2xl bg-surface px-3 py-2.5 text-xs text-muted">
        <Play className="h-3.5 w-3.5 text-charcoal" fill="currentColor" />
        {t("landing.demo.listenEnd")}
      </p>
      <span className="mt-auto flex items-center justify-center gap-2 rounded-full bg-success py-3.5 text-sm font-semibold text-white">
        <Check className="h-4 w-4" strokeWidth={2.4} />
        {t("status.Heeded")}
      </span>
    </div>
  );
}

/** The scheduled reminder card used in the hero and the story. */
export function ReminderCardMock({ className = "", style, showChip = true, chipClass = "" }: { className?: string; style?: CSSProperties; showChip?: boolean; chipClass?: string }) {
  return (
    <div className={`card p-4 text-start ${className}`} style={style} aria-hidden="true">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-xl border border-line bg-ivory text-charcoal">
          <Mic className="h-4.5 w-4.5" strokeWidth={1.7} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold leading-snug">{t("landing.demo.title")}</p>
          <p className="mt-1 text-xs text-muted">{t("landing.demo.time")}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
            <User className="h-3 w-3" strokeWidth={1.8} />
            {t("landing.demo.to")}
          </p>
        </div>
        {showChip && (
          <span className={`chip chip-scheduled flex-none ${chipClass}`}>
            {t("status.Scheduled")}
          </span>
        )}
      </div>
    </div>
  );
}
