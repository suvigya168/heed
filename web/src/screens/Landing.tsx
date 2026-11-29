import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CalendarClock, Check, CircleCheck, History as HistoryIcon, Mic, Plus } from "lucide-react";
import { LanguageSelect } from "../components/LanguagePicker";
import { t, type Key } from "../i18n";
import { IncomingScreen, Phone, PlaybackScreen, ReminderCardMock, Waveform } from "../landing/parts";
import LiveWave from "../landing/LiveWave";
import Story from "../landing/Story";
import { useScrub } from "../landing/scrub";
import "../landing/landing.css";
import "../landing/landing-motion.css";

/** Where "Get started" leads: the existing sign-up flow, unchanged. */
export const SIGNUP_PATH = "/setup/permissions";

/** In-page nav targets, in nav order. */
export const NAV: { id: string; key: Key }[] = [
  { id: "product", key: "landing.nav.product" },
  { id: "how", key: "landing.nav.how" },
  { id: "families", key: "landing.nav.families" },
  { id: "faq", key: "landing.nav.faq" },
];

function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Scrolls to a section, smoothly unless the visitor asked for less motion. */
function jump(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  e.preventDefault();
  el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", `#${id}`);
}

/** A serif headline: plain text, then an italic accent, then the orange full stop. */
function Headline({ plain, accent, as: Tag = "h2", className = "" }: { plain?: ReactNode; accent: ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <Tag className={`serif m-0 ${className}`}>
      {plain}
      {plain ? " " : null}
      <em>{accent}</em>
      <span className="stop">{t("landing.stop")}</span>
    </Tag>
  );
}

function NavBar({ onStart }: { onStart: () => void }) {
  return (
    <header className="nav">
      <nav className="nav-pill" aria-label={t("landing.navLabel")}>
        <a href="#top" className="logo" onClick={(e) => jump(e, "top")} dir="ltr" aria-label="heed">
          heed<span className="stop">.</span>
        </a>
        <div className="nav-links">
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} onClick={(e) => jump(e, n.id)}>
              {t(n.key)}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <LanguageSelect />
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onStart}>
            {t("landing.cta")}
          </button>
        </div>
      </nav>
    </header>
  );
}

function Hero({ onStart }: { onStart: () => void }) {
  return (
    <section id="top" className="hero" data-scrub="exit-crossing">
      <div className="wrap">
        <h1 className="serif m-0">
          <span className="block">{t("landing.hero.line1")}</span>
          <em className="block">
            {t("landing.hero.line2")}
            <span className="stop">{t("landing.stop")}</span>
          </em>
        </h1>
        <p className="hero-sub">{t("landing.hero.sub")}</p>
        <div className="hero-ctas">
          <button type="button" className="btn btn-primary" onClick={onStart}>
            {t("landing.cta")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </button>
          <a href="#how" className="btn btn-outline" onClick={(e) => jump(e, "how")}>
            {t("landing.seeHow")}
          </a>
        </div>
      </div>

      {/* The thin line across the lower hero. It continues into the story below. */}
      <div className="hero-line hero-drift-line">
        <svg className="line" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          <path
            className="draw-in"
            pathLength={1}
            d="M0 100 H570 C590 100 595 118 610 118 S630 100 640 100 H860 C890 100 905 70 940 70 S985 100 1000 100"
            fill="none"
            stroke="color-mix(in srgb, var(--ink) 55%, transparent)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* mic with the curved spoken caption */}
        <div className="on-line" style={{ insetInlineStart: "11%", transform: "translate(calc(-50% * var(--dir)), -50%)" }}>
          <svg className="absolute -top-[118px] left-1/2 hidden -translate-x-1/2 md:block" width="230" height="120" viewBox="0 0 230 120" aria-hidden="true">
            <path id="hero-arc" d="M20 112 A 95 95 0 0 1 210 112" fill="none" />
            <text className="serif" fontSize="19" fill="var(--ink)" letterSpacing="1">
              <textPath href="#hero-arc" startOffset="50%" textAnchor="middle">
                “{t("landing.hero.phrase")}”
              </textPath>
            </text>
          </svg>
          <span className="mic-btn">
            <Mic className="h-6 w-6" strokeWidth={1.7} />
            <span className="sr-only">{t("landing.hero.phrase")}</span>
          </span>
        </div>

        {/* waveform pill */}
        <div className="on-line hidden md:block" style={{ insetInlineStart: "24%", transform: "translateY(-50%)" }} aria-hidden="true">
          <span className="wave-pill" dir="ltr">
            <Waveform n={12} gap={7} height={24} stroke={2.4} seed={3} />
          </span>
        </div>

        {/* live waveform, then dots */}
        <div className="on-line flex items-center gap-3" style={{ insetInlineStart: "clamp(96px, 44%, 44%)", transform: "translate(calc(-50% * var(--dir)), -50%)" }} aria-hidden="true">
          <span className="bg-ivory px-2" dir="ltr">
            <LiveWave />
          </span>
          <span className="hidden gap-1.5 bg-ivory px-1 md:flex">
            <i className="h-1 w-1 rounded-full bg-charcoal" />
            <i className="h-1 w-1 rounded-full bg-charcoal" />
            <i className="h-1 w-1 rounded-full bg-charcoal" />
          </span>
        </div>

        {/* scheduled card */}
        <div className="hero-card on-line hidden md:block" style={{ insetInlineStart: "64%", width: "min(300px, 24vw)", transform: "translateY(-62%) rotate(calc(-2deg * var(--dir)))" }}>
          <ReminderCardMock />
        </div>

        {/* check mark at the far right */}
        <div className="on-line" style={{ insetInlineStart: "94%", top: "35%", transform: "translate(calc(-50% * var(--dir)), -50%)" }} aria-hidden="true">
          <span className="check-dot">
            <Check className="h-5 w-5" strokeWidth={2.4} />
          </span>
        </div>
      </div>

      {/* On phones the card sits under the line. */}
      <div className="wrap md:hidden">
        <ReminderCardMock className="mx-auto mt-2 max-w-sm" />
      </div>
    </section>
  );
}

function DarkBand() {
  return (
    <section id="product" className="band section" data-scrub="cover">
      <div className="wrap grid items-center gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <h2 className="serif m-0 text-[clamp(2.75rem,5.6vw,4.75rem)] leading-[1.02]">
            {t("landing.band.title")}
            <span className="stop">{t("landing.stop")}</span>
            <em className="mt-2 block" style={{ color: "var(--band-ink)" }}>
              {t("landing.band.italic")}
              <span className="stop">{t("landing.stop")}</span>
            </em>
          </h2>
          <span className="underline-accent mt-6" />
        </div>
        <div className="band-phones flex flex-col items-center gap-8 sm:flex-row sm:items-start sm:justify-center">
          <Phone className="band-phone-a">
            <IncomingScreen />
          </Phone>
          <Phone className="band-phone-b sm:mt-16">
            <PlaybackScreen />
          </Phone>
        </div>
      </div>
    </section>
  );
}

const STEPS: { title: Key; body: Key; icon: ReactNode }[] = [
  { title: "landing.simple.s1.title", body: "landing.simple.s1.body", icon: <Mic className="h-6 w-6" strokeWidth={1.4} /> },
  { title: "landing.simple.s2.title", body: "landing.simple.s2.body", icon: <Waveform n={7} gap={5} height={22} stroke={2} seed={4} /> },
  { title: "landing.simple.s3.title", body: "landing.simple.s3.body", icon: <CircleCheck className="h-6 w-6" strokeWidth={1.4} /> },
];

function Simple() {
  return (
    <section id="how" className="section" data-scrub="enter">
      <div className="wrap grid gap-12 xl:grid-cols-[minmax(0,3fr)_minmax(0,9fr)] xl:items-center">
        <div>
          <h2 className="serif m-0 text-[clamp(2.75rem,5vw,4rem)] leading-[1.02]">
            <span className="block">{t("landing.simple.title1")}</span>
            <em>{t("landing.simple.title2")}</em>
            <span className="stop">{t("landing.stop")}</span>
          </h2>
          <span className="underline-accent mt-5" />
        </div>
        <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className={`card lift simple-card simple-card-${i + 1} flex flex-col gap-3 p-6`}>
              <div className="flex items-start justify-between gap-3">
                <span className="serif flex h-9 w-9 items-center justify-center rounded-full bg-peach text-lg text-orange-dark" dir="ltr">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-orange-dark" aria-hidden="true">
                  {s.icon}
                </span>
              </div>
              <h3 className="m-0 mt-2 text-lg font-semibold">{t(s.title)}</h3>
              <p className="m-0 text-sm leading-relaxed text-muted">{t(s.body)}</p>
              {i === 0 && (
                <div className="mt-1 flex gap-2" aria-hidden="true">
                  <span className="chip bg-peach text-orange-dark">English</span>
                  <span className="chip border border-line" lang="hi">
                    हिंदी
                  </span>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const FEATURES: { title: Key; body: Key; icon: ReactNode }[] = [
  { title: "landing.feature.f1.title", body: "landing.feature.f1.body", icon: <CalendarClock className="h-7 w-7" strokeWidth={1.3} /> },
  { title: "landing.feature.f2.title", body: "landing.feature.f2.body", icon: <CircleCheck className="h-7 w-7" strokeWidth={1.3} /> },
  { title: "landing.feature.f3.title", body: "landing.feature.f3.body", icon: <HistoryIcon className="h-7 w-7" strokeWidth={1.3} /> },
];

function Features() {
  return (
    <section className="pb-24 lg:pb-36" data-scrub="enter">
      <div className="wrap">
        <ul className="features m-0 list-none p-0">
          {FEATURES.map((f, i) => (
            <li key={f.title} className={`feature feature-${i + 1} flex items-start gap-4 py-8 md:px-8 md:first:ps-0 md:last:pe-0`}>
              <span className="mt-0.5 text-charcoal" aria-hidden="true">
                {f.icon}
              </span>
              <div>
                <h3 className="m-0 text-base font-semibold">{t(f.title)}</h3>
                <p className="m-0 mt-1 text-sm text-muted">{t(f.body)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export const FAQ_KEYS: [Key, Key][] = [
  ["landing.faq.q1", "landing.faq.a1"],
  ["landing.faq.q2", "landing.faq.a2"],
  ["landing.faq.q3", "landing.faq.a3"],
  ["landing.faq.q4", "landing.faq.a4"],
  ["landing.faq.q5", "landing.faq.a5"],
];

function Faq() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section id="faq" className="section">
      <div className="wrap grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-20">
        <div>
          <Headline accent={t("landing.faq.title")} className="text-[clamp(2.5rem,4.4vw,3.5rem)] leading-[1.05]" />
          <span className="underline-accent mt-5" />
        </div>
        <div className="border-t border-[color:var(--hair)]">
          {FAQ_KEYS.map(([q, a], i) => {
            const isOpen = open === i;
            return (
              <div key={q} className="border-b border-[color:var(--hair)]">
                <h3 className="m-0">
                  <button type="button" className="faq-q" aria-expanded={isOpen} aria-controls={`faq-a-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(isOpen ? null : i)}>
                    <span>{t(q)}</span>
                    <span className="faq-icon" aria-hidden="true">
                      <Plus className="h-4 w-4" strokeWidth={1.6} />
                    </span>
                  </button>
                </h3>
                <div id={`faq-a-${i}`} role="region" aria-labelledby={`faq-q-${i}`} hidden={!isOpen}>
                  <p className="m-0 max-w-[38rem] pb-6 text-base leading-relaxed text-muted">{t(a)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Closing({ onStart }: { onStart: () => void }) {
  return (
    <section className="section text-center">
      <div className="wrap flex flex-col items-center">
        <span className="mb-12 block h-px w-full bg-[color:var(--hair)]" />
        <Headline plain={t("landing.closing.line")} accent={t("landing.closing.heard")} className="max-w-[16ch] text-[clamp(2.75rem,6vw,5.25rem)] leading-[1.02]" />
        <button type="button" className="btn btn-primary mt-10" onClick={onStart}>
          {t("landing.cta")}
          <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="wrap">
      <div className="flex flex-col gap-5 border-t border-[color:var(--hair)] py-8 text-sm text-muted md:flex-row md:items-center md:justify-between">
        <span className="logo text-2xl" dir="ltr">
          heed<span className="stop">.</span>
        </span>
        <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label={t("landing.navLabel")}>
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} onClick={(e) => jump(e, n.id)} className="text-muted no-underline hover:text-charcoal">
              {t(n.key)}
            </a>
          ))}
        </nav>
        <p className="m-0 max-w-sm">{t("landing.footer.note")}</p>
      </div>
      <div className="pb-6 sm:hidden">
        <LanguageSelect />
      </div>
    </footer>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  useScrub(root);
  const start = () => navigate(SIGNUP_PATH);
  return (
    <div ref={root} className="landing flex-1">
      <NavBar onStart={start} />
      <main>
        <Hero onStart={start} />
        <DarkBand />
        <Simple />
        <Features />
        <Story />
        <Faq />
        <Closing onStart={start} />
      </main>
      <Footer />
    </div>
  );
}
