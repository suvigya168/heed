import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Mic, User } from "lucide-react";
import { t, type Key } from "../i18n";
import { IncomingScreen, Logo, Phone, PlaybackScreen, ReminderCardMock, Waveform } from "./parts";
import { prefersReducedMotion, scrubProgress } from "./scrub";
import "./story.css";

/**
 * The scroll story. A 700vh track holds one sticky stage; scroll progress p (0 to 1)
 * across the track drives every beat (story.css). Each caption owns a band of p.
 * Two beats are timed instead of scrubbed: Listen starts when p reaches 0.60 and
 * Acknowledge when p reaches 0.72. Each plays once, and resets when the reader
 * scrolls back above its trigger, so it can play again.
 */
export const STORY: { title: Key; body: Key; from: number; to: number }[] = [
  { title: "landing.story.s1.title", body: "landing.story.s1.body", from: 0, to: 0.12 },
  { title: "landing.story.s2.title", body: "landing.story.s2.body", from: 0.12, to: 0.24 },
  { title: "landing.story.s3.title", body: "landing.story.s3.body", from: 0.24, to: 0.31 },
  { title: "landing.story.s4.title", body: "landing.story.s4.body", from: 0.31, to: 0.5 },
  { title: "landing.story.s5.title", body: "landing.story.s5.body", from: 0.5, to: 0.6 },
  { title: "landing.story.s6.title", body: "landing.story.s6.body", from: 0.6, to: 0.72 },
  { title: "landing.story.s7.title", body: "landing.story.s7.body", from: 0.72, to: 1 },
];

export const LISTEN_AT = 0.6;
export const ACK_AT = 0.72;
export const LISTEN_MS = 6000;

/** Which timed beats are on at progress p. Below a trigger the beat is off again, so it can replay. */
export function timedBeats(p: number): { listen: boolean; ack: boolean } {
  return { listen: p >= LISTEN_AT, ack: p >= ACK_AT };
}

function Clock() {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="var(--surface)" stroke="var(--line-ink)" strokeWidth="1" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <line key={i} x1={50 + Math.sin(a) * 38} y1={50 - Math.cos(a) * 38} x2={50 + Math.sin(a) * 42} y2={50 - Math.cos(a) * 42} stroke="var(--muted)" strokeWidth="1.2" />;
      })}
      <line x1="50" y1="50" x2="50" y2="22" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      <line x1="50" y1="50" x2="68" y2="62" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="50" cy="50" r="2.6" fill="var(--ink)" />
    </svg>
  );
}

function ClipPill({ className = "" }: { className?: string }) {
  return (
    <div className={`card flex items-center gap-3 rounded-full px-4 py-2.5 ${className}`}>
      <span dir="ltr">
        <Waveform n={10} gap={5} height={22} stroke={2.2} played={1} seed={5} />
      </span>
      <span className="text-start leading-tight">
        <span className="block text-xs font-semibold">{t("landing.demo.to")}</span>
        <span className="block text-[11px] text-muted">{t("landing.demo.time")}</span>
      </span>
    </div>
  );
}

function HeededBubble({ className = "" }: { className?: string }) {
  return (
    <div className={`card flex items-center gap-3 px-5 py-4 ${className}`}>
      <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-success text-white">
        <Check className="h-5 w-5" strokeWidth={2.4} />
      </span>
      <span className="text-start">
        <span className="serif flex items-center gap-1.5 text-2xl leading-none">
          {t("status.Heeded")} <Check className="h-5 w-5 text-success" strokeWidth={2.2} />
        </span>
        <span className="mt-1 block text-sm text-muted">{t("landing.demo.told")}</span>
      </span>
    </div>
  );
}

/** Phone 1: the sender's Home, with a slot where the scheduled card lands. */
function SenderScreen() {
  return (
    <div className="absolute inset-0 flex flex-col px-5 pt-12">
      <span className="st-p1-logo">
        <Logo on="paper" />
      </span>
      <p className="m-0 mt-5 text-sm font-semibold">{t("home.upcoming")}</p>
      <div className="st-slot mt-3" />
      <div className="mt-3 h-12 rounded-2xl border border-line" />
      <div className="mt-3 h-12 rounded-2xl border border-line" />
    </div>
  );
}

/** The stage: a 640 x 640 scene scaled to fit its box. Every part reads the track's --p (story.css). */
function Scene({ timeRef }: { timeRef: React.Ref<HTMLSpanElement> }) {
  const box = useRef<HTMLDivElement>(null);
  // Scale the scene to the box (layout only on resize, never per frame).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => el.style.setProperty("--k", String(Math.min(el.clientWidth, el.clientHeight) / 640));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={box} className="st-box" aria-hidden="true">
      <div className="st-scene">
        {/* Hairline rings that widen with scroll (from the reference's backdrop) */}
        <div className="st-rings">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`st-ring st-ring-${i}`} />
          ))}
        </div>

        {/* 01 Speak: the mic, its waveform and the spoken phrase */}
        <div className="st-mic">
          <span className="mic-btn mic-btn-lg">
            <Mic className="h-11 w-11" strokeWidth={1.4} />
          </span>
        </div>
        <div className="st-wave" dir="ltr">
          <Waveform n={26} gap={10} height={64} stroke={4} played={1} seed={0.6} />
        </div>
        <div className="st-phrase">
          <span className="card inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm">
            <Mic className="h-4 w-4" strokeWidth={1.8} />“{t("landing.story.phrase")}”
          </span>
        </div>

        {/* 02 Create: the clock */}
        <div className="st-clock">
          <Clock />
        </div>

        {/* 03 Schedule: phone 1 rises, zooms and untilts */}
        <div className="st-phone st-phone1">
          <Phone>
            <SenderScreen />
          </Phone>
        </div>

        {/* 04 Deliver: the trail, then phone 2 */}
        <svg className="st-trail" viewBox="0 0 640 640" width="640" height="640">
          <path className="st-trail-path" pathLength={1} d="M190 250 C 260 100, 380 100, 450 250" fill="none" stroke="var(--line-ink)" strokeWidth="1" />
        </svg>
        <div className="st-phone st-phone2">
          <Phone>
            <div className="st-incoming absolute inset-0">
              <IncomingScreen actionsClass="st-actions" acceptClass="st-accept" />
            </div>
            <div className="st-playback absolute inset-0 bg-ivory">
              <PlaybackScreen live time="0:00" timeRef={timeRef} />
              <div className="st-status absolute inset-x-4 top-[300px] flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-success text-white">
                  <Check className="h-4 w-4" strokeWidth={2.4} />
                </span>
                <span className="leading-tight">
                  <span className="block text-sm font-semibold">{t("status.Heeded")}</span>
                  <span className="flex items-center gap-1 text-[11px] text-muted">
                    <User className="h-3 w-3" />
                    {t("landing.demo.name")}
                  </span>
                </span>
              </div>
            </div>
          </Phone>
        </div>

        {/* 02 to 03: the reminder card, which ends on phone 1's screen */}
        <div className="st-card">
          <ReminderCardMock chipClass="st-chip" />
        </div>

        {/* 04: the clip and its labels travel along the curve */}
        <div className="st-clip">
          <ClipPill />
        </div>

        {/* 07 Acknowledge: ripple and bubble (timed), then into phone 2 (scrubbed) */}
        <div className="st-ack">
          <span className="st-ripple" />
          <span className="st-ripple st-ripple-2" />
          <div className="st-ack-pop">
            <HeededBubble />
          </div>
        </div>
      </div>
    </div>
  );
}

/** What each step looks like when finished. Shown, in order, instead of the stage for reduced motion. */
function Still({ i }: { i: number }) {
  switch (i) {
    case 0:
      return (
        <div className="flex flex-wrap items-center gap-4">
          <span className="mic-btn">
            <Mic className="h-6 w-6" strokeWidth={1.7} />
          </span>
          <span className="card rounded-full px-4 py-2 text-sm">“{t("landing.story.phrase")}”</span>
        </div>
      );
    case 1:
      return <ReminderCardMock className="max-w-xs" />;
    case 2:
      return (
        <div className="still-phone">
          <Phone>
            <SenderScreen />
          </Phone>
        </div>
      );
    case 3:
      return <ClipPill className="inline-flex" />;
    case 4:
      return (
        <div className="still-phone">
          <Phone>
            <IncomingScreen />
          </Phone>
        </div>
      );
    case 5:
      return (
        <div className="still-phone">
          <Phone>
            <PlaybackScreen />
          </Phone>
        </div>
      );
    default:
      return <HeededBubble className="inline-flex" />;
  }
}

export default function Story() {
  const track = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const [beats, setBeats] = useState({ listen: false, ack: false });
  // The timed beats start hidden only once this script is running (before that, and without it, the end states show).
  const [timed, setTimed] = useState(false);
  useLayoutEffect(() => {
    if (!prefersReducedMotion()) setTimed(true);
  }, []);

  // The two timed beats follow progress: on when it passes the trigger, off again below it.
  useEffect(() => {
    const el = track.current;
    if (!el || prefersReducedMotion()) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const next = timedBeats(scrubProgress("contain", r.top, r.height, window.innerHeight));
      setBeats((b) => (b.listen === next.listen && b.ack === next.ack ? b : next));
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
    };
  }, []);

  // 06 Listen: the time counts up once, alongside the CSS fill; it resets when the beat resets.
  useEffect(() => {
    const el = time.current;
    if (!el) return;
    if (!beats.listen) {
      el.textContent = "0:00";
      return;
    }
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const f = Math.min(1, (performance.now() - t0) / LISTEN_MS);
      const s = Math.round(f * 67);
      el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (f >= 1) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, [beats.listen]);

  return (
    <section id="how" className="story" aria-labelledby="story-title">
      <div className="wrap story-head">
        <h2 id="story-title" className="serif section-title">
          {t("landing.story.title1")} <span className="italic">{t("landing.story.title2")}</span>
          <span className="stop">{t("landing.stop")}</span>
        </h2>
        <span className="underline-accent" />
      </div>

      <div ref={track} className="story-track" data-scrub="contain">
        <div className={`story-stage wrap ${timed ? "is-timed" : ""} ${beats.listen ? "run-listen" : ""} ${beats.ack ? "run-ack" : ""}`}>
          <div className="story-captions" aria-hidden="true">
            {STORY.map((s, i) => (
              <div key={s.title} className="cap" style={{ ["--from" as string]: i === 0 ? -1 : s.from, ["--to" as string]: i === STORY.length - 1 ? 2 : s.to }}>
                <p className="cap-num" dir="ltr">
                  {String(i + 1).padStart(2, "0")}
                </p>
                <p className="serif cap-title">{t(s.title)}</p>
                <span className="underline-accent" />
                <p className="cap-body">{t(s.body)}</p>
              </div>
            ))}
          </div>
          <Scene timeRef={time} />
        </div>
      </div>

      {/* The same seven steps as a list: read by screen readers, and shown instead of the stage with reduced motion. */}
      <ol className="story-list wrap">
        {STORY.map((s, i) => (
          <li key={s.title} className="story-step">
            <p className="cap-num" dir="ltr">
              {String(i + 1).padStart(2, "0")}
            </p>
            <h3 className="serif cap-title">{t(s.title)}</h3>
            <p className="cap-body">{t(s.body)}</p>
            <div className="story-still">
              <Still i={i} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
