import { Fragment, useEffect, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Menu, Mic, Plus, X } from "lucide-react";
import { LanguageSelect } from "../components/LanguagePicker";
import { t, type Key } from "../i18n";
import { IncomingScreen, LOGO, Logo, Phone, PlaybackScreen, ReminderCardMock, Waveform } from "../landing/parts";
import LiveWave from "../landing/LiveWave";
import Story from "../landing/Story";
import { useScrub } from "../landing/scrub";
import "../landing/landing.css";
import "../landing/landing-motion.css";

/** Where "Get started" leads: the existing sign-up flow, unchanged. */
export const SIGNUP_PATH = "/setup/permissions";

export { LOGO };

export type FaqTab = "families" | "clinics";

/** In-page nav, in order. Two links open the FAQ on a given tab. */
export const NAV: { id: string; key: Key; target: string; tab?: FaqTab }[] = [
  { id: "nav-product", key: "landing.nav.product", target: "product" },
  { id: "nav-how", key: "landing.nav.how", target: "how" },
  { id: "nav-families", key: "landing.nav.families", target: "faq", tab: "families" },
  { id: "nav-clinics", key: "landing.nav.clinics", target: "faq", tab: "clinics" },
  { id: "nav-faq", key: "landing.nav.faq", target: "faq" },
];

export const FAQ: Record<FaqTab, [Key, Key][]> = {
  families: [
    ["landing.faq.q1", "landing.faq.a1"],
    ["landing.faq.q2", "landing.faq.a2"],
    ["landing.faq.q3", "landing.faq.a3"],
  ],
  clinics: [
    ["landing.faq.q4", "landing.faq.a4"],
    ["landing.faq.q5", "landing.faq.a5"],
    ["landing.faq.q6", "landing.faq.a6"],
  ],
};

function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Scrolls to a section after the next paint (so a tab switch has rendered). Short hops are smooth;
 * a long one (past the 700vh story) jumps, so the story does not race past. Reduced motion always jumps.
 */
function scrollToId(id: string) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const far = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 3;
    el.scrollIntoView({ behavior: reducedMotion() || far ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  });
}

function NavLinks({ go, className = "" }: { go: (e: MouseEvent<HTMLAnchorElement>, n: (typeof NAV)[number]) => void; className?: string }) {
  return (
    <>
      {NAV.map((n) => (
        <a key={n.id} href={`#${n.target}`} data-nav={n.id} className={className} onClick={(e) => go(e, n)}>
          {t(n.key)}
        </a>
      ))}
    </>
  );
}

function NavBar({ onStart, go }: { onStart: () => void; go: (e: MouseEvent<HTMLAnchorElement>, n: (typeof NAV)[number]) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (e: MouseEvent<HTMLAnchorElement>, n: (typeof NAV)[number]) => {
    setOpen(false);
    go(e, n);
  };
  return (
    <header className="nav">
      <nav className={`nav-pill ${open ? "is-open" : ""}`} aria-label={t("landing.navLabel")}>
        <a href="#product" className="nav-logo" onClick={(e) => pick(e, NAV[0])}>
          <Logo on="charcoal" />
        </a>
        <div className="nav-links">
          <NavLinks go={pick} />
        </div>
        <div className="nav-end">
          <button type="button" className="btn btn-primary btn-sm" onClick={onStart}>
            {t("landing.cta")}
          </button>
          <button
            type="button"
            className="nav-menu-btn"
            aria-expanded={open}
            aria-controls="nav-menu"
            aria-label={open ? t("landing.menu.close") : t("landing.menu.open")}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-5 w-5" strokeWidth={1.6} /> : <Menu className="h-5 w-5" strokeWidth={1.6} />}
          </button>
        </div>
        <div id="nav-menu" className="nav-menu" hidden={!open}>
          <NavLinks go={pick} />
          <div className="nav-menu-lang">
            <LanguageSelect />
          </div>
        </div>
      </nav>
    </header>
  );
}

/** One line of the headline, split into words that rise in one after another (60 ms apart). */
function Words({ text, from, stop = false }: { text: string; from: number; stop?: boolean }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span className="rise-word" style={{ ["--i" as string]: from + i }}>
            {w}
            {stop && i === words.length - 1 ? <span className="stop">{t("landing.stop")}</span> : null}
          </span>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </>
  );
}

function Hero({ onStart }: { onStart: () => void }) {
  const line1 = t("landing.hero.line1");
  return (
    <section id="product" className="hero" data-scrub="exit-crossing">
      <div className="wrap">
        <h1 className="serif hero-title">
          <span className="block">
            <Words text={line1} from={0} />
          </span>
          <span className="block italic">
            <Words text={t("landing.hero.line2")} from={line1.split(" ").length} stop />
          </span>
        </h1>
        <p className="hero-sub">{t("landing.hero.sub")}</p>
        <div className="hero-ctas">
          <button type="button" className="btn btn-primary" onClick={onStart}>
            {t("landing.cta")}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
          </button>
          <a
            href="#how"
            className="btn btn-outline"
            onClick={(e) => {
              e.preventDefault();
              scrollToId("how");
            }}
          >
            {t("landing.seeHow")}
          </a>
        </div>
      </div>

      {/* The thin curved line under the headline: mic, waveform pill, live waveform, scheduled card. */}
      <div className="hero-line hero-drift-line">
        <svg className="line" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          <path
            className="draw-in"
            pathLength={1}
            d="M0 104 C 90 104 120 86 190 86 S 300 104 380 104 H 560 C 620 104 640 120 700 120 S 820 96 1000 96"
            fill="none"
            stroke="var(--line-ink)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        <div className="on-line hero-mic" aria-hidden="true">
          <svg className="hero-arc" width="248" height="120" viewBox="0 0 248 120">
            <path id="hero-arc" d="M21 112 A 103 103 0 0 1 227 112" fill="none" />
            <text className="serif" fontSize="19" fill="var(--ink)" direction="ltr">
              <textPath href="#hero-arc" startOffset="50%" textAnchor="middle">
                “{t("landing.hero.phrase")}”
              </textPath>
            </text>
          </svg>
          <span className="mic-btn">
            <Mic className="h-6 w-6" strokeWidth={1.7} />
          </span>
        </div>
        <p className="sr-only">“{t("landing.hero.phrase")}”</p>

        <div className="on-line hero-pill" aria-hidden="true">
          <span className="wave-pill" dir="ltr">
            <Waveform n={12} gap={7} height={24} stroke={2.4} seed={3} />
          </span>
        </div>

        <div className="on-line hero-live" aria-hidden="true">
          <span className="hero-live-bg" dir="ltr">
            <LiveWave />
          </span>
        </div>

        <div className="on-line hero-card">
          <ReminderCardMock />
        </div>
      </div>

      {/* On phones the card sits under the line. */}
      <div className="wrap hero-card-mobile">
        <ReminderCardMock className="mx-auto max-w-sm" />
      </div>
    </section>
  );
}

function DarkBand() {
  return (
    <section className="band section" data-scrub="cover" aria-labelledby="band-title">
      <div className="wrap band-grid">
        <div>
          <h2 id="band-title" className="serif band-title">
            {t("landing.band.title")}
            <span className="stop">{t("landing.stop")}</span>
            <span className="band-italic italic">
              {t("landing.band.italic")}
              <span className="stop">{t("landing.stop")}</span>
            </span>
          </h2>
          <span className="underline-accent" />
        </div>
        <div className="band-phones">
          <Phone className="band-phone-a">
            <IncomingScreen />
          </Phone>
          <Phone className="band-phone-b">
            <PlaybackScreen />
          </Phone>
        </div>
      </div>
    </section>
  );
}

const POINTS: { title: Key; body: Key }[] = [
  { title: "landing.simple.s1.title", body: "landing.simple.s1.body" },
  { title: "landing.simple.s2.title", body: "landing.simple.s2.body" },
  { title: "landing.simple.s3.title", body: "landing.simple.s3.body" },
];

function Points() {
  return (
    <section id="points" className="section" data-scrub="enter" aria-labelledby="points-title">
      <div className="wrap points-grid">
        <div>
          <h2 id="points-title" className="serif section-title">
            <span className="block">{t("landing.simple.title1")}</span>
            <span className="italic">{t("landing.simple.title2")}</span>
            <span className="stop">{t("landing.stop")}</span>
          </h2>
          <span className="underline-accent" />
        </div>
        <ol className="points">
          {POINTS.map((s, i) => (
            <li key={s.title} className={`card lift point point-${i + 1}`}>
              <span className="point-num serif" dir="ltr">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="point-title">{t(s.title)}</h3>
              <p className="point-body">{t(s.body)}</p>
              {i === 0 && (
                <div className="point-chips">
                  <span className="chip chip-on">English</span>
                  <span className="chip" lang="hi">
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

function Faq({ tab, setTab }: { tab: FaqTab; setTab: (t: FaqTab) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const tabs: { id: FaqTab; key: Key }[] = [
    { id: "families", key: "landing.nav.families" },
    { id: "clinics", key: "landing.nav.clinics" },
  ];
  const tabRefs = useRef<Record<FaqTab, HTMLButtonElement | null>>({ families: null, clinics: null });
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next: FaqTab = tab === "families" ? "clinics" : "families";
    setTab(next);
    tabRefs.current[next]?.focus();
  };
  return (
    <section id="faq" className="section" aria-labelledby="faq-title">
      <div className="wrap faq-grid">
        <div>
          <h2 id="faq-title" className="serif section-title italic">
            {t("landing.faq.title")}
            <span className="stop">{t("landing.stop")}</span>
          </h2>
          <span className="underline-accent" />
        </div>
        <div>
          <div className="faq-tabs" role="tablist" aria-labelledby="faq-title" onKeyDown={onKey}>
            {tabs.map((x) => (
              <button
                key={x.id}
                ref={(el) => void (tabRefs.current[x.id] = el)}
                type="button"
                role="tab"
                id={`faq-tab-${x.id}`}
                aria-selected={tab === x.id}
                aria-controls={`faq-panel-${x.id}`}
                tabIndex={tab === x.id ? 0 : -1}
                className="faq-tab"
                onClick={() => setTab(x.id)}
              >
                {t(x.key)}
              </button>
            ))}
          </div>
          {tabs.map((x) => (
            <div key={x.id} id={`faq-panel-${x.id}`} role="tabpanel" aria-labelledby={`faq-tab-${x.id}`} hidden={tab !== x.id} className="faq-list">
              {FAQ[x.id].map(([q, a], i) => {
                const id = `${x.id}-${i}`;
                const isOpen = open === id;
                return (
                  <div key={q} className="faq-row">
                    <h3 className="m-0">
                      <button type="button" className="faq-q" aria-expanded={isOpen} aria-controls={`faq-a-${id}`} id={`faq-q-${id}`} onClick={() => setOpen(isOpen ? null : id)}>
                        <span>{t(q)}</span>
                        <span className="faq-icon" aria-hidden="true">
                          <Plus className="h-4 w-4" strokeWidth={1.6} />
                        </span>
                      </button>
                    </h3>
                    <div id={`faq-a-${id}`} role="region" aria-labelledby={`faq-q-${id}`} hidden={!isOpen}>
                      <p className="faq-a">{t(a)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing({ onStart }: { onStart: () => void }) {
  return (
    <section className="section closing" aria-labelledby="closing-title">
      <div className="wrap closing-inner">
        <h2 id="closing-title" className="serif closing-title italic">
          {t("landing.closing.line")}
          <span className="stop">{t("landing.stop")}</span>
        </h2>
        <button type="button" className="btn btn-primary" onClick={onStart}>
          {t("landing.cta")}
          <ArrowRight className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </section>
  );
}

function Footer({ go }: { go: (e: MouseEvent<HTMLAnchorElement>, n: (typeof NAV)[number]) => void }) {
  return (
    <footer className="wrap footer">
      <div className="footer-row">
        <a href="#product" className="footer-logo" onClick={(e) => go(e, NAV[0])}>
          <Logo on="paper" />
        </a>
        <nav className="footer-links" aria-label={t("landing.footerNav")}>
          <NavLinks go={go} />
        </nav>
      </div>
      <div className="footer-row footer-meta">
        <p className="m-0">{t("landing.footer.note")}</p>
        <LanguageSelect />
      </div>
    </footer>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<FaqTab>("families");
  useScrub(root);
  const start = () => navigate(SIGNUP_PATH);
  const go = (e: MouseEvent<HTMLAnchorElement>, n: (typeof NAV)[number]) => {
    e.preventDefault();
    if (n.tab) setTab(n.tab);
    scrollToId(n.target);
  };
  // A shared link like /#faq still lands on its section.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id && document.getElementById(id)) document.getElementById(id)!.scrollIntoView({ block: "start" });
  }, []);
  return (
    <div ref={root} className="landing flex-1">
      <NavBar onStart={start} go={go} />
      <main>
        <Hero onStart={start} />
        <Story />
        <DarkBand />
        <Points />
        <Faq tab={tab} setTab={setTab} />
        <Closing onStart={start} />
      </main>
      <Footer go={go} />
    </div>
  );
}
