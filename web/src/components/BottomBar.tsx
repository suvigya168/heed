import { BellRing, Home, Mic } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLive } from "../state/live";
import { langInfo, t } from "../i18n";

/** Screens that show the bottom bar. It is rendered once by App, so its indicator can slide between items. */
export const BOTTOM_BAR_PATHS = [/^\/home$/, /^\/pending$/, /^\/history$/, /^\/history\/contact\//];

/** Home, one-tap voice start, and Pending with a live count badge. */
export default function BottomBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { pendingCount } = useLive();
  const active: "home" | "pending" | null = pathname === "/home" ? "home" : pathname === "/pending" ? "pending" : null;
  const item = (on: boolean) => `relative flex flex-col items-center gap-0.5 py-1 text-xs font-semibold ${on ? "text-orange-dark" : "text-muted"}`;

  return (
    <nav
      className="sticky bottom-0 z-20 mt-auto grid grid-cols-3 items-center border-t border-line bg-ivory/95 px-6 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur"
      aria-label={t("nav.main")}
    >
      {/* Active indicator: one pill that slides between Home and Pending. */}
      <span
        className="nav-indicator pointer-events-none absolute left-6 right-6 top-0 flex"
        style={{ opacity: active ? 1 : 0 }}
        aria-hidden="true"
      >
        <span className="flex w-1/3 justify-center" style={{ transform: `translateX(${active === "pending" ? (langInfo().dir === "rtl" ? -200 : 200) : 0}%)`, transition: "inherit" }}>
          <span className="h-1 w-10 rounded-b-full bg-accent" />
        </span>
      </span>

      <button type="button" className={item(active === "home")} onClick={() => navigate("/home")} aria-current={active === "home" ? "page" : undefined}>
        <Home className="h-6 w-6" />
        {t("common.home")}
      </button>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => navigate("/new?listen=1")}
          className="-mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-orange text-white shadow-lg ring-4 ring-ivory"
          aria-label={t("nav.speak")}
        >
          <Mic className="h-7 w-7" />
        </button>
      </div>
      <button
        type="button"
        className={item(active === "pending")}
        onClick={() => navigate("/pending")}
        aria-label={t("nav.pendingCount", { n: pendingCount })}
        aria-current={active === "pending" ? "page" : undefined}
      >
        <span className="relative">
          <BellRing className="h-6 w-6" />
          {pendingCount > 0 && (
            <span
              key={pendingCount}
              className="pop-in absolute -end-3 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent"
            >
              {pendingCount > 99 ? "99+" : pendingCount}
            </span>
          )}
        </span>
        {t("nav.pending")}
      </button>
    </nav>
  );
}
