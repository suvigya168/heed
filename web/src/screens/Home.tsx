import { Mic, Settings as SettingsIcon, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Contact, type Reminder } from "../api/client";
import NotificationsBanner from "../components/NotificationsBanner";
import Button from "../components/Button";
import Logo from "../components/Logo";
import { Avatar, DemoBadge } from "../components/ui";
import { countdown, formatWhen } from "../lib/format";
import { useAuth } from "../state/auth";
import { SkeletonList } from "../components/Skeleton";
import { useLive } from "../state/live";
import { langInfo, reminderTitle, t } from "../i18n";

function greeting(hour: number): string {
  if (hour < 12) return t("home.morning");
  if (hour < 17) return t("home.afternoon");
  return t("home.evening");
}

export default function Home() {
  const navigate = useNavigate();
  const user = useAuth().user!;
  const firstName = (user.displayName ?? "").split(/\s+/)[0];
  // Urdu (right-to-left) uses its own comma and full stop; <bdi> keeps a Latin-script name from reordering them.
  const rtl = langInfo().dir === "rtl";
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [contactsError, setContactsError] = useState(false);
  const [upcoming, setUpcoming] = useState<Reminder[] | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const live = useLive();

  const [upcomingError, setUpcomingError] = useState(false);

  const loadUpcoming = useCallback(() => {
    api<{ reminders: Reminder[]; serverNow: number }>("/reminders?role=sent&status=Scheduled")
      .then((r) => {
        setOffset(Date.now() - r.serverNow);
        setUpcoming(r.reminders.filter((x) => x.scheduledAt > r.serverNow).sort((a, b) => a.scheduledAt - b.scheduledAt));
        setUpcomingError(false);
      })
      .catch(() => setUpcomingError(true)); // never pretend "nothing scheduled" when it just failed to load
  }, []);

  const loadContacts = useCallback(() => {
    setContactsError(false);
    api<{ contacts: Contact[] }>("/contacts")
      .then((r) => setContacts(r.contacts))
      .catch(() => setContactsError(true));
  }, []);

  useEffect(() => {
    loadContacts();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [loadContacts]);

  // Refresh Upcoming on every live reminder event.
  useEffect(loadUpcoming, [loadUpcoming, live.version]);

  const onHeed = contacts?.filter((c) => c.onHeed) ?? [];
  const serverNow = now - offset;
  const shownUpcoming = (upcoming ?? []).filter((r) => r.scheduledAt > serverNow);

  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <header className="flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => navigate("/contacts")} className="rounded-full p-2 hover:bg-peach/40" aria-label={t("home.contacts")}>
            <Users className="h-6 w-6" />
          </button>
          <button type="button" onClick={() => navigate("/settings")} className="rounded-full p-2 hover:bg-peach/40" aria-label={t("home.settings")}>
            <SettingsIcon className="h-6 w-6" />
          </button>
        </div>
      </header>

      <button
        type="button"
        onClick={() => navigate("/settings")}
        className="mt-5 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-start"
        aria-label={t("home.openProfile")}
      >
        <Avatar name={user.displayName} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{user.displayName}</span>
          {user.authMode === "demo" ? <DemoBadge /> : <span className="text-sm text-muted">{t("common.verified")}</span>}
        </span>
      </button>

      <h1 className="mt-6 text-3xl font-extrabold leading-tight">
        {greeting(new Date().getHours())}
        {rtl ? "،" : ","}
        <br />
        <bdi>{firstName}</bdi>
        {rtl ? "۔" : "."}
      </h1>

      <Button className="mt-5 w-full" onClick={() => navigate("/new?listen=1")} icon={<Mic className="h-5 w-5" />}>
        {t("home.newReminder")}
      </Button>

      <NotificationsBanner />

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">{t("home.upcoming")}{upcoming ? ` (${shownUpcoming.length})` : ""}</h2>
          <button type="button" onClick={() => navigate("/history")} className="rounded-full px-2 py-1 text-sm font-semibold text-orange-dark hover:bg-peach/40">
            {t("home.seeAll")}
          </button>
        </div>
        {upcomingError && !upcoming ? (
          <p className="text-sm text-muted">
            Could not load upcoming reminders.{" "}
            <button type="button" onClick={loadUpcoming} className="font-semibold text-orange-dark underline">
              {t("common.tryAgain")}
            </button>
          </p>
        ) : !upcoming ? (
          <SkeletonList rows={2} label={t("common.loading")} />
        ) : shownUpcoming.length === 0 ? (
          <p className="text-sm text-muted">{t("home.nothingScheduled")}</p>
        ) : (
          <ul className="list-stagger space-y-2">
            {shownUpcoming.slice(0, 3).map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
                <Mic className="h-5 w-5 shrink-0 text-orange" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{reminderTitle(r.title)}</p>
                  <p className="truncate text-xs text-muted">
                    {t("home.to", { name: r.recipient.displayName ?? t("common.someone") })} · {formatWhen(r.scheduledAt)}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-orange-dark tabular-nums" aria-live="off">
                  <span key={countdown(r.scheduledAt - serverNow)} className="tick-in">{countdown(r.scheduledAt - serverNow)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">{t("home.contactsOnHeed")}{contacts ? ` (${onHeed.length})` : ""}</h2>
          {contacts && contacts.length > 0 && (
            <button type="button" onClick={() => navigate("/contacts")} className="rounded-full px-2 py-1 text-sm font-semibold text-orange-dark hover:bg-peach/40">
              {t("home.seeAll")}
            </button>
          )}
        </div>
        {contactsError ? (
          <p className="text-sm text-muted">
            Could not load contacts.{" "}
            <button type="button" onClick={loadContacts} className="font-semibold text-orange-dark underline">
              {t("common.tryAgain")}
            </button>
          </p>
        ) : !contacts ? (
          <SkeletonList rows={2} label={t("common.loading")} />
        ) : onHeed.length === 0 ? (
          <button
            type="button"
            onClick={() => navigate("/contacts")}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-orange bg-surface p-4 text-start"
          >
            <UserPlus className="h-6 w-6 text-orange" />
            <span>
              <span className="block font-semibold">{t("home.findPeople")}</span>
              <span className="block text-sm text-muted">{t("home.findPeopleDesc")}</span>
            </span>
          </button>
        ) : (
          <ul className="list-stagger space-y-2">
            {onHeed.slice(0, 3).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/history/contact/${c.user!.id}`)}
                  className="card-lift flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-start"
                >
                  <Avatar name={c.name} size={36} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                  <span className="text-xs font-semibold text-orange-dark">{t("home.history")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex-1" />
    </main>
  );
}
