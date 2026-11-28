import { FlaskConical, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, audioUrl, type Contact, type Reminder } from "../api/client";
import Button from "../components/Button";
import Player from "../components/Player";
import Recorder from "../components/Recorder";
import { BackHeader, ErrorNote, Spinner, TextField } from "../components/ui";
import { formatWhen, mmss } from "../lib/format";
import type { Recording } from "../lib/recorder";
import { uuid } from "../lib/uuid";

/** "YYYY-MM-DDTHH:mm" in local time, for <input type="datetime-local">. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Test-only page for milestone 4: record, upload, and play back through the
 * real authenticated audio endpoint. Listening here never changes any status.
 */
export default function AudioLab() {
  const navigate = useNavigate();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [recipientId, setRecipientId] = useState("");
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(Date.now() + 60 * 60 * 1000));
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [reminders, setReminders] = useState<Reminder[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Reminder | null>(null);
  const [recorderKey, setRecorderKey] = useState(0);
  const requestId = useRef(uuid());

  const loadReminders = useCallback(async () => {
    try {
      const res = await api<{ reminders: Reminder[] }>("/reminders");
      setReminders(res.reminders);
      setListError(null);
    } catch (e) {
      setListError(e instanceof Error ? e.message : "Could not load reminders.");
    }
  }, []);

  useEffect(() => {
    void loadReminders();
    api<{ contacts: Contact[] }>("/contacts")
      .then((r) => {
        const onHeed = r.contacts.filter((c) => c.onHeed);
        setContacts(onHeed);
        if (onHeed[0]?.user) setRecipientId(onHeed[0].user.id);
      })
      .catch(() => setContacts([]));
  }, [loadReminders]);

  async function send() {
    if (!recording) return;
    setSending(true);
    setSendError(null);
    setSent(null);
    try {
      const form = new FormData();
      form.append("recipientId", recipientId);
      form.append("title", title.trim());
      form.append("scheduledAt", String(new Date(when).getTime()));
      form.append("mimeType", recording.mimeType);
      form.append("durationMs", String(recording.durationMs));
      form.append("clientRequestId", requestId.current);
      form.append("audio", recording.blob, "recording");
      const res = await api<{ reminder: Reminder }>("/reminders", { form });
      setSent(`Uploaded: "${res.reminder.title}" (${mmss(res.reminder.durationMs)}, ${res.reminder.mimeType}) for ${formatWhen(res.reminder.scheduledAt)}.`);
      requestId.current = uuid();
      setRecording(null);
      setRecorderKey((k) => k + 1); // fresh recorder; the old preview URL is revoked on unmount
      setTitle("");
      await loadReminders();
    } catch (e) {
      setSendError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-10 pt-6">
      <BackHeader title="Audio test page" to="/settings" />
      <p className="mt-4 flex items-start gap-2 rounded-xl bg-peach/60 px-3 py-2 text-sm">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Test page for recording and playback. Listening here never changes any reminder status. Delivery, the incoming screen and
          Heeded come in later milestones.
        </span>
      </p>

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wide text-muted">1. Record</h2>
      <Recorder key={recorderKey} onChange={setRecording} />

      {recording && (
        <section className="mt-5 space-y-4 rounded-3xl border border-line bg-surface p-5">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">2. Upload as a reminder</h2>
          <p className="text-xs text-muted">
            Recorded as <code>{recording.mimeType}</code>, {mmss(recording.durationMs)} by the timer. This creates a real reminder
            scheduled for the time below.
          </p>
          {contacts === null ? (
            <p className="text-sm text-muted">Loading contacts…</p>
          ) : contacts.length === 0 ? (
            <div className="space-y-2">
              <p className="text-sm">You need a contact who is on Heed to upload a reminder.</p>
              <Button variant="outline" onClick={() => navigate("/contacts")}>Open contacts</Button>
            </div>
          ) : (
            <>
              <label htmlFor="lab-to" className="block">
                <span className="mb-1 block text-sm font-semibold">To</span>
                <select
                  id="lab-to"
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                  className="h-12 w-full rounded-xl border border-line bg-surface px-3"
                >
                  {contacts.map((c) => (
                    <option key={c.id} value={c.user!.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <TextField id="lab-title" label="Title (optional)" value={title} onChange={setTitle} maxLength={80} placeholder="Voice reminder" />
              <label htmlFor="lab-when" className="block">
                <span className="mb-1 block text-sm font-semibold">When</span>
                <input
                  id="lab-when"
                  type="datetime-local"
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                  className="h-12 w-full rounded-xl border border-line bg-surface px-3"
                />
              </label>
              {sendError && <ErrorNote>{sendError}</ErrorNote>}
              <Button className="w-full" onClick={() => void send()} disabled={sending || !recipientId || !when} icon={<Send className="h-5 w-5" />}>
                {sending ? "Uploading…" : "Upload"}
              </Button>
            </>
          )}
        </section>
      )}
      {sent && <p className="mt-4 rounded-xl bg-surface px-3 py-2 text-sm text-sage-ink" role="status">{sent}</p>}

      <h2 className="mt-8 mb-2 text-sm font-bold uppercase tracking-wide text-muted">3. Play from the server</h2>
      {selected && (
        <section className="mb-4 rounded-3xl border-2 border-orange bg-surface p-5">
          <p className="font-semibold">{selected.title}</p>
          <p className="mb-3 text-xs text-muted">
            {selected.role === "sent" ? `To ${selected.recipient.displayName}` : `From ${selected.sender.displayName}`} · status stays{" "}
            <strong>{selected.status}</strong>
          </p>
          <Player key={selected.id} src={audioUrl(selected.id)} durationMs={selected.durationMs} requireFullListen />
          <Button variant="ghost" className="mt-3 w-full" onClick={() => void loadReminders().then(() => setSelected(null))}>
            Close player
          </Button>
        </section>
      )}
      {listError ? (
        <div className="space-y-2">
          <ErrorNote>{listError}</ErrorNote>
          <Button variant="outline" onClick={() => void loadReminders()}>Try again</Button>
        </div>
      ) : !reminders ? (
        <Spinner label="Loading reminders" />
      ) : reminders.length === 0 ? (
        <p className="text-sm text-muted">No reminders yet. Record and upload one above, or ask a contact to send you one.</p>
      ) : (
        <ul className="space-y-2">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{r.title}</p>
                <p className="truncate text-xs text-muted">
                  {r.role === "sent" ? `To ${r.recipient.displayName}` : `From ${r.sender.displayName}`} · {formatWhen(r.scheduledAt)} ·{" "}
                  {mmss(r.durationMs)} · {r.status}
                </p>
              </div>
              <Button variant="outline" className="min-h-10 px-4 text-sm" onClick={() => setSelected(r)}>
                Listen
              </Button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
