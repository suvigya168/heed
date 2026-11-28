import { Mic, Settings as SettingsIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Logo from "../components/Logo";
import { Avatar, DemoBadge } from "../components/ui";
import { useAuth } from "../state/auth";

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * Home for a signed-in user. Contacts, New Reminder and the bottom bar arrive in
 * later milestones; no button is shown until it works.
 */
export default function Home() {
  const navigate = useNavigate();
  const user = useAuth().user!;
  const firstName = (user.displayName ?? "").split(/\s+/)[0];

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <header className="flex items-center justify-between">
        <Logo />
        <button
          type="button"
          onClick={() => navigate("/settings")}
          className="rounded-full p-2 hover:bg-peach/40"
          aria-label="Settings"
        >
          <SettingsIcon className="h-6 w-6" />
        </button>
      </header>

      <button
        type="button"
        onClick={() => navigate("/settings")}
        className="mt-5 flex items-center gap-3 rounded-2xl border border-line bg-white p-3 text-left"
        aria-label="Open your profile settings"
      >
        <Avatar name={user.displayName} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{user.displayName}</span>
          {user.authMode === "demo" ? <DemoBadge /> : <span className="text-sm text-muted">Verified</span>}
        </span>
      </button>

      <h1 className="mt-6 text-3xl font-extrabold leading-tight">
        {greeting(new Date().getHours())},
        <br />
        {firstName}.
      </h1>

      <section className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-peach">
          <Mic className="h-10 w-10 text-orange" />
        </div>
        <h2 className="mt-6 text-2xl font-bold">No reminders yet</h2>
        <p className="mt-2 max-w-xs text-muted">Record a voice reminder to get started.</p>
      </section>
    </main>
  );
}
