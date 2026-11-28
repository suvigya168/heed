import { History, Home, Mic } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

/** Home, one-tap voice start, and History. */
export default function BottomBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const item = (active: boolean) => `flex flex-col items-center gap-0.5 px-6 py-1 text-xs font-semibold ${active ? "text-orange-dark" : "text-muted"}`;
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
      <button type="button" className={item(pathname === "/history")} onClick={() => navigate("/history")}>
        <History className="h-6 w-6" />
        History
      </button>
    </nav>
  );
}
