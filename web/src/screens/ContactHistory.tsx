import { Mic } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, type Contact } from "../api/client";
import Button from "../components/Button";
import HistoryList from "../components/HistoryList";
import { Avatar, BackHeader, ErrorNote, Spinner } from "../components/ui";
import { t } from "../i18n";

/** History with one contact (SPEC 13.10), opened from Home or Contacts. */
export default function ContactHistory() {
  const { userId = "" } = useParams();
  const navigate = useNavigate();
  const [contact, setContact] = useState<Contact | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api<{ contacts: Contact[] }>("/contacts")
      .then((r) => setContact(r.contacts.find((c) => c.user?.id === userId) ?? null))
      .catch((e) => setError(e instanceof Error ? e.message : t("history.contactLoadError")));
  };
  useEffect(load, [userId]);

  if (error) {
    return (
      <main className="flex flex-1 flex-col px-6 pt-6">
        <BackHeader title={t("home.history")} to="/home" />
        <div className="mt-8 space-y-3">
          <ErrorNote>{error}</ErrorNote>
          <Button variant="outline" onClick={load}>
            {t("common.tryAgain")}
          </Button>
        </div>
      </main>
    );
  }
  if (contact === undefined) return <Spinner label={t("common.loading")} />;
  if (contact === null) {
    return (
      <main className="flex flex-1 flex-col px-6 pt-6">
        <BackHeader title={t("home.history")} to="/home" />
        <div className="mt-10 text-center">
          <h1 className="text-xl font-bold">{t("history.contactNotFound")}</h1>
          <p className="mt-2 text-sm text-muted">{t("history.contactNotFoundBody")}</p>
          <Button className="mt-6" onClick={() => navigate("/contacts")}>
            {t("new.openContacts")}
          </Button>
        </div>
      </main>
    );
  }

  const newForContact = () => navigate(`/new?to=${encodeURIComponent(userId)}`);
  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <BackHeader title={t("home.history")} to="/home" />
      <div className="mt-4 flex items-center gap-3">
        <Avatar name={contact.name} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold">{contact.name}</p>
          {contact.user?.displayName && contact.user.displayName !== contact.name && (
            <p className="text-xs text-muted">{t("contacts.onHeedAs", { name: contact.user.displayName ?? t("common.someone") })}</p>
          )}
        </div>
        <Button className="min-h-10 px-4 text-sm" onClick={newForContact} icon={<Mic className="h-4 w-4" />}>
          {t("new.another")}
        </Button>
      </div>
      <HistoryList withUserId={userId} emptyAction={newForContact} />
    </main>
  );
}
