import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Mic, User } from "lucide-react";
import { t, type Key } from "../i18n";
import { IncomingScreen, Phone, PlaybackScreen, ReminderCardMock, Waveform } from "./parts";
import { prefersReducedMotion } from "./scrub";
import "./story.css";

export const STORY: { title: Key; body: Key }[] = [
  { title: "landing.story.s1.title", body: "landing.story.s1.body" },
  { title: "landing.story.s2.title", body: "landing.story.s2.body" },
  { title: "landing.story.s3.title", body: "landing.story.s3.body" },
  { title: "landing.story.s4.title", body: "landing.story.s4.body" },
  { title: "landing.story.s5.title", body: "landing.story.s5.body" },
  { title: "landing.story.s6.title", body: "landing.story.s6.body" },
  { title: "landing.story.s7.title", body: "landing.story.s7.body" },
];

/** Index of the Listen and Acknowledge steps: the two timed (not scrubbed) moments. */
const LISTEN = 5;
const ACK = 6;
const LISTEN_MS = 3600;

function Clock() {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="var(--surface)" stroke="color-mix(in srgb, var(--ink) 18%, transparent)" strokeWidth="1.2" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return <line key={i} x1={50 + Math.sin(a) * 38} y1={50 - Math.cos(a) * 38} x2={50 + Math.sin(a) * 42} y2={50 - Math.cos(a) * 42} stroke="var(--muted)" strokeWidth="1.2" />;
      })}
      <line x1="50" y1="50" x2="50" y2="22" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      <line x1="50" y1="50" x2="68" y2="62" stroke="var(--orange)" strokeWidth="2" strokeLinecap="round" />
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
    <div className={`card flex items-center gap-3 px-5 py-4 ${className}`} style={{ borderRadius: 24 }}>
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

/** The sticky stage: one 600 x 600 scene, scaled to fit, whose parts are driven by the story's --p. */
function Stage({ runListen, runAck }: { runListen: boolean; runAck: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);

  // Scale the 600 px scene to the column (layout only on resize, never per frame).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => el.style.setProperty("--k", String(Math.min(1, el.clientWidth / 600)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 06 Listen: the time counts up once, alongside the CSS fill.
  useEffect(() => {
    const el = time.current;
    if (!el || !runListen) return;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const f = Math.min(1, (performance.now() - t0) / LISTEN_MS);
      const s = Math.round(f * 67);
      el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (f >= 1) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, [runListen]);

  return (
    <div ref={box} className={`st-box ${runListen ? "run-listen" : ""} ${runAck ? "run-ack" : ""}`} aria-hidden="true">
      <div className="st-scene">
        {/* 01 Speak: mic and waveform */}
        <div className="st-mic" style={{ insetInlineStart: 70, top: 240 }}>
          <span className="flex h-[120px] w-[120px] items-center justify-center rounded-full bg-peach text-orange-dark ring-[14px] ring-peach/40">
            <Mic className="h-12 w-12" strokeWidth={1.5} />
          </span>
        </div>
        <div className="st-wave" style={{ insetInlineStart: 230, top: 270 }} dir="ltr">
          <Waveform n={26} gap={11} height={60} stroke={4} played={1} seed={0.6} />
        </div>
        <div className="st-phrase" style={{ insetInlineStart: 120, top: 420 }}>
          <span className="card inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm">
            <Mic className="h-4 w-4 text-orange-dark" strokeWidth={1.8} />“{t("landing.hero.phrase")}”
          </span>
        </div>

        {/* 03 Schedule: the clock */}
        <div className="st-clock" style={{ insetInlineStart: 400, top: 70, width: 150, height: 150 }}>
          <Clock />
        </div>

        {/* 04 Deliver: phone 1 (sender) */}
        <div className="st-phone1" style={{ insetInlineStart: 63, top: 57 }}>
          <Phone className="st-phone-scale">
            <div className="absolute inset-0 flex flex-col px-5 pt-12">
              <span className="logo text-3xl" dir="ltr">
                heed<span className="stop">.</span>
              </span>
            </div>
          </Phone>
        </div>

        {/* 02 Create to 04 Deliver: the reminder card */}
        <div className="st-card" style={{ insetInlineStart: 130, top: 245, width: 340 }}>
          <ReminderCardMock chipStyle={{ opacity: "var(--chip)" }} />
        </div>

        {/* 04 to 05: the trail, then phone 2 (recipient) */}
        <svg className="st-trail" viewBox="0 0 600 600" width="600" height="600">
          <path d="M180 330 C 250 170, 360 170, 432 330" fill="none" stroke="var(--orange)" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
        </svg>
        <div className="st-phone2" style={{ insetInlineStart: 315, top: 57 }}>
          <Phone className="st-phone-scale">
            <div className="st-incoming absolute inset-0">
              <IncomingScreen className="st-incoming-inner" actionsClass="st-actions" acceptClass="st-accept" />
            </div>
            <div className="st-playback absolute inset-0 bg-ivory">
              <PlaybackScreen live time="0:00" timeRef={time} />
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

        {/* 04 to 05: the audio clip, with its labels, travelling along the curve */}
        <div className="st-clip" style={{ insetInlineStart: 95, top: 305 }}>
          <ClipPill />
        </div>

        {/* 07 Acknowledge: ripple and bubble (timed), then into phone 2 (scrubbed) */}
        <div className="st-ack" style={{ insetInlineStart: 20, top: 250 }}>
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

/** What each step looks like when it has finished. Shown instead of the stage for reduced motion. */
function Still({ i }: { i: number }) {
  switch (i) {
    case 0:
      return (
        <div className="flex flex-wrap items-center gap-4">
          <span className="mic-btn">
            <Mic className="h-6 w-6" strokeWidth={1.7} />
          </span>
          <span dir="ltr">
            <Waveform n={18} gap={7} height={36} stroke={3} played={1} />
          </span>
          <span className="card rounded-full px-4 py-2 text-sm">“{t("landing.hero.phrase")}”</span>
        </div>
      );
    case 1:
      return <ReminderCardMock className="max-w-xs" showChip={false} />;
    case 2:
      return (
        <div className="flex items-center gap-4">
          <ReminderCardMock className="max-w-xs flex-1" />
          <span className="h-16 w-16 flex-none">
            <Clock />
          </span>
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
  const [active, setActive] = useState(0);
  const [runListen, setRunListen] = useState(false);
  const [runAck, setRunAck] = useState(false);
  const steps = useRef<(HTMLLIElement | null)[]>([]);

  // Which step is in view. Drives the two timed moments, which run once.
  useEffect(() => {
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    steps.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (active >= LISTEN) setRunListen(true);
    if (active >= ACK) setRunAck(true);
  }, [active]);

  return (
    <section id="families" className="story">
      <div className="wrap pt-24 lg:pt-36">
        <h2 className="serif m-0 text-[clamp(2.75rem,5vw,4rem)] leading-[1.02]">
          {t("landing.story.title1")} <em>{t("landing.story.title2")}</em>
          <span className="stop">{t("landing.stop")}</span>
        </h2>
        <span className="underline-accent mt-5" />
      </div>
      <div className="story-track wrap" data-scrub="contain">
        <div className="story-stage">
          <Stage runListen={runListen} runAck={runAck} />
        </div>
        <ol className="story-steps">
          {STORY.map((s, i) => (
            <li key={s.title} ref={(el) => void (steps.current[i] = el)} data-step={i} className={`story-step ${active === i ? "is-active" : ""}`}>
              <p className="story-num m-0" dir="ltr">
                {String(i + 1).padStart(2, "0")}
              </p>
              <h3 className="serif m-0 mt-2 text-[clamp(2rem,3.4vw,3rem)] leading-none">{t(s.title)}</h3>
              <span className="underline-accent mt-4" style={{ width: 40 }} />
              <p className="m-0 mt-4 max-w-[26rem] text-base leading-relaxed text-muted">{t(s.body)}</p>
              <div className="story-still mt-8">
                <Still i={i} />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
