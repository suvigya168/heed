import { Mic, Settings as SettingsIcon, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Contact } from "../api/client";
import Logo from "../components/Logo";
import { Avatar, DemoBadge } from "../components/ui";
import { useAuth } from "../state/auth";

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * Home for a signed-in user. New Reminder and the bottom bar arrive in later
 * milestones; no button is shown until it works.
 */
export default function Home() {
  const navigate = useNavigate();
  const user = useAuth().user!;
  const firstName = (user.displayName ?? "").split(/\s+/)[0];
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [contactsError, setContactsError] = useState(false);

  useEffect(() => {
    api<{ contacts: Contact[] }>("/contacts")
      .then((r) => setContacts(r.contacts))
      .catch(() => setContactsError(true));
  }, []);

  const onHeed = contacts?.filter((c) => c.onHeed) ?? [];

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <header className="flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => navigate("/contacts")} className="rounded-full p-2 hover:bg-peach/40" aria-label="Contacts">
            <Users className="h-6 w-6" />
          </button>
          <button type="button" onClick={() => navigate("/settings")} className="rounded-full p-2 hover:bg-peach/40" aria-label="Settings">
            <SettingsIcon className="h-6 w-6" />
          </button>
        </div>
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

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">Contacts on Heed{contacts ? ` (${onHeed.length})` : ""}</h2>
          {contacts && contacts.length > 0 && (
            <button type="button" onClick={() => navigate("/contacts")} className="rounded-full px-2 py-1 text-sm font-semibold text-orange-dark hover:bg-peach/40">
              See all
            </button>
          )}
        </div>
        {contactsError ? (
          <p className="text-sm text-muted">Could not load contacts. Open Contacts to try again.</p>
        ) : !contacts ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : onHeed.length === 0 ? (
          <button
            type="button"
            onClick={() => navigate("/contacts")}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-orange bg-white p-4 text-left"
          >
            <UserPlus className="h-6 w-6 text-orange" />
            <span>
              <span className="block font-semibold">Find people on Heed</span>
              <span className="block text-sm text-muted">Add the people you want to remind.</span>
            </span>
          </button>
        ) : (
          <ul className="space-y-2">
            {onHeed.slice(0, 3).map((c) => (
              <li key={c.id} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
                <Avatar name={c.name} size={36} />
                <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-peach">
          <Mic className="h-9 w-9 text-orange" />
        </div>
        <h2 className="mt-5 text-xl font-bold">No reminders yet</h2>
        <p className="mt-2 max-w-xs text-muted">Record a voice reminder to get started.</p>
      </section>
    </main>
  );
}
