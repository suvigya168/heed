import { Mic } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, type Contact } from "../api/client";
import BottomBar from "../components/BottomBar";
import Button from "../components/Button";
import HistoryList from "../components/HistoryList";
import { Avatar, BackHeader, ErrorNote, Spinner } from "../components/ui";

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
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load the contact."));
  };
  useEffect(load, [userId]);

  if (error) {
    return (
      <main className="flex flex-1 flex-col px-6 pt-6">
        <BackHeader title="History" to="/home" />
        <div className="mt-8 space-y-3">
          <ErrorNote>{error}</ErrorNote>
          <Button variant="outline" onClick={load}>
            Try again
          </Button>
        </div>
      </main>
    );
  }
  if (contact === undefined) return <Spinner label="Loading" />;
  if (contact === null) {
    return (
      <main className="flex flex-1 flex-col px-6 pt-6">
        <BackHeader title="History" to="/home" />
        <div className="mt-10 text-center">
          <h1 className="text-xl font-bold">Contact not found</h1>
          <p className="mt-2 text-sm text-muted">This person is not one of your contacts on Heed.</p>
          <Button className="mt-6" onClick={() => navigate("/contacts")}>
            Open contacts
          </Button>
        </div>
      </main>
    );
  }

  const newForContact = () => navigate(`/new?to=${encodeURIComponent(userId)}`);
  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <BackHeader title="History" to="/home" />
      <div className="mt-4 flex items-center gap-3">
        <Avatar name={contact.name} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold">{contact.name}</p>
          {contact.user?.displayName && contact.user.displayName !== contact.name && (
            <p className="text-xs text-muted">On Heed as {contact.user.displayName}</p>
          )}
        </div>
        <Button className="min-h-10 px-4 text-sm" onClick={newForContact} icon={<Mic className="h-4 w-4" />}>
          New reminder
        </Button>
      </div>
      <HistoryList withUserId={userId} emptyAction={newForContact} />
      <BottomBar />
    </main>
  );
}
