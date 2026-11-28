import { BellRing, Home, Mic } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLive } from "../state/live";

/** Home, one-tap voice start, and Pending with a live count badge. */
export default function BottomBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { pendingCount } = useLive();
  const item = (active: boolean) => `relative flex flex-col items-center gap-0.5 px-6 py-1 text-xs font-semibold ${active ? "text-orange-dark" : "text-muted"}`;
  return (
    <nav className="sticky bottom-0 z-20 -mx-6 mt-6 flex items-center justify-around border-t border-line bg-ivory/95 px-6 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur">
      <button type="button" className={item(pathname === "/home")} onClick={() => navigate("/home")}>
        <Home className="h-6 w-6" />
        Home
      </button>
      <button
        type="button"
        onClick={() => navigate("/new?listen=1")}
        className="-mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-orange text-white shadow-lg ring-4 ring-ivory"
        aria-label="Speak a new reminder"
      >
        <Mic className="h-7 w-7" />
      </button>
      <button type="button" className={item(pathname === "/pending")} onClick={() => navigate("/pending")} aria-label={`Pending, ${pendingCount} for you`}>
        <BellRing className="h-6 w-6" />
        Pending
        {pendingCount > 0 && (
          <span className="absolute right-3 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">
            {pendingCount > 99 ? "99+" : pendingCount}
          </span>
        )}
      </button>
    </nav>
  );
}
