import { Check, ContactRound, Search, Share2, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Contact, type MatchResult } from "../api/client";
import Button from "../components/Button";
import { Avatar, BackHeader, ErrorNote, formatPhone } from "../components/ui";
import { contactPickerSupported, pickContacts } from "../lib/contactPicker";
import { SkeletonList } from "../components/Skeleton";
import { invite } from "../lib/invite";

const EXPLAINED_KEY = "heed.contactsExplained";

/** Shown before any contact access. Nothing is read until the user chooses. */
function Explanation({ onPick, onManual }: { onPick: (() => void) | null; onManual: () => void }) {
  return (
    <section className="flex flex-1 flex-col">
      <div className="mt-8 flex h-20 w-20 items-center justify-center self-center rounded-full bg-peach">
        <ShieldCheck className="h-9 w-9 text-orange" />
      </div>
      <h2 className="mt-6 text-center text-2xl font-bold">Find people on Heed</h2>
      <p className="mt-3 text-center text-lg leading-relaxed">
        Heed finds which of your contacts already use Heed. Only the numbers you choose are checked.
      </p>
      <ul className="mt-6 space-y-2 text-sm text-muted">
        <li>• Heed never reads your whole address book.</li>
        <li>• Numbers that are not on Heed are kept only in your own list.</li>
        <li>• Nobody else can see your contacts. Others see only your name.</li>
      </ul>
      {!onPick && (
        <p className="mt-6 rounded-xl bg-surface px-3 py-2 text-sm text-muted">
          This browser cannot share contacts with web apps, so add numbers by hand.
        </p>
      )}
      <div className="flex-1" />
      <div className="mt-8 space-y-3">
        {onPick && (
          <Button className="w-full" onClick={onPick} icon={<ContactRound className="h-5 w-5" />}>
            Choose contacts
          </Button>
        )}
        <Button variant={onPick ? "outline" : "primary"} className="w-full" onClick={onManual} icon={<UserPlus className="h-5 w-5" />}>
          Add by number
        </Button>
      </div>
    </section>
  );
}

/** Review of picked contacts: shows match results; nothing is saved until the user confirms. */
function PickReview(props: {
  results: (MatchResult & { name: string })[];
  onSave: (rows: { name: string; phone: string }[]) => Promise<void>;
  onCancel: () => void;
}) {
  const savable = props.results.filter((r) => r.valid && !r.self);
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(props.results.flatMap((r, i) => (r.valid && !r.self ? [i] : []))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await props.onSave(props.results.filter((_, i) => chosen.has(i)).map((r) => ({ name: r.name, phone: r.phone! })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save contacts.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-ivory p-6 shadow-xl sm:rounded-3xl">
        <h2 id="review-title" className="text-xl font-bold">
          Add {chosen.size} contact{chosen.size === 1 ? "" : "s"}?
        </h2>
        <p className="mt-1 text-sm text-muted">
          {props.results.filter((r) => r.onHeed && !r.self).length} on Heed · {savable.filter((r) => !r.onHeed).length} not on Heed
        </p>
        <ul className="mt-4 flex-1 space-y-2 overflow-y-auto">
          {props.results.map((r, i) => {
            const disabled = !r.valid || r.self;
            const on = chosen.has(i);
            return (
              <li key={`${r.input}-${i}`}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setChosen((prev) => {
                    const next = new Set(prev);
                    if (next.has(i)) next.delete(i);
                    else next.add(i);
                    return next;
                  })}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left disabled:opacity-60"
                  aria-pressed={on}
                >
                  <Avatar name={r.name || r.user?.displayName || null} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.name || (r.phone ? formatPhone(r.phone) : r.input)}</span>
                    <span className="block text-xs text-muted">
                      {r.self ? "Your own number" : !r.valid ? `${r.input}: not a valid mobile number` : r.onHeed ? `On Heed${r.user?.displayName ? ` as ${r.user.displayName}` : ""}` : `${formatPhone(r.phone!)} · Not on Heed`}
                    </span>
                  </span>
                  {!disabled && (
                    <span className={`flex h-6 w-6 items-center justify-center rounded-md border-2 ${on ? "border-success bg-success text-white" : "border-charcoal/40"}`} aria-hidden="true">
                      {on && <Check className="h-4 w-4" strokeWidth={3} />}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
        <div className="mt-4 flex flex-col gap-3">
          <Button className="w-full" onClick={() => void save()} disabled={busy || chosen.size === 0}>
            {busy ? "Saving…" : `Save ${chosen.size} contact${chosen.size === 1 ? "" : "s"}`}
          </Button>
          <Button variant="outline" className="w-full" onClick={props.onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}

function ContactRow(props: { contact: Contact; onInvite?: () => void; onRemove: () => Promise<void> }) {
  const { contact } = props;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const heedName = contact.user?.displayName;
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
      <Avatar name={contact.name} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{contact.name}</p>
        <p className="truncate text-xs text-muted">
          {contact.onHeed && heedName && heedName !== contact.name ? `On Heed as ${heedName}` : formatPhone(contact.phone)}
        </p>
      </div>
      {confirm ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={async () => {
              setBusy(true);
              try {
                await props.onRemove();
              } finally {
                setBusy(false);
                setConfirm(false);
              }
            }}
            disabled={busy}
            className="rounded-full bg-danger px-3 py-1.5 text-sm font-semibold text-on-danger"
          >
            Remove
          </button>
          <button type="button" onClick={() => setConfirm(false)} className="rounded-full p-2 hover:bg-peach/40" aria-label="Keep contact">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <>
          {props.onInvite && (
            <button type="button" onClick={props.onInvite} className="inline-flex items-center gap-1 rounded-full border border-orange px-3 py-1.5 text-sm font-semibold text-orange-dark hover:bg-peach/40">
              <Share2 className="h-4 w-4" /> Invite
            </button>
          )}
          <button type="button" onClick={() => setConfirm(true)} className="rounded-full p-2 text-muted hover:bg-peach/40" aria-label={`Remove ${contact.name}`}>
            <Trash2 className="h-4 w-4" />
          </button>
        </>
      )}
    </li>
  );
}

export default function Contacts() {
  const navigate = useNavigate();
  const pickerOk = contactPickerSupported();
  const [explained, setExplained] = useState(() => localStorage.getItem(EXPLAINED_KEY) === "1");
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [manualText, setManualText] = useState<string | null>(null);
  const [review, setReview] = useState<(MatchResult & { name: string })[] | null>(null);
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ contacts: Contact[] }>("/contacts");
      setContacts(res.contacts);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load contacts.");
    }
  }, []);

  // Sync on open and whenever the app comes back to the foreground.
  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  function markExplained() {
    localStorage.setItem(EXPLAINED_KEY, "1");
    setExplained(true);
  }

  async function startPick() {
    markExplained();
    setError(null);
    setNotice(null);
    setPicking(true);
    try {
      const candidates = await pickContacts();
      if (candidates.length === 0) return;
      const res = await api<{ results: MatchResult[] }>("/contacts/match", {
        method: "POST",
        body: { phones: candidates.map((c) => c.phone) },
      });
      setReview(res.results.map((r, i) => ({ ...r, name: candidates[i].name })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check those contacts.");
    } finally {
      setPicking(false);
    }
  }

  async function saveReviewed(rows: { name: string; phone: string }[]) {
    const res = await api<{ saved: Contact[] }>("/contacts", { method: "POST", body: { contacts: rows } });
    setReview(null);
    setNotice(`Saved ${res.saved.length} contact${res.saved.length === 1 ? "" : "s"}.`);
    await load();
  }

  async function doInvite(name: string) {
    setError(null);
    setNotice(null);
    const r = await invite();
    if (r.kind === "copied") setNotice(`Invite message copied. Paste it to ${name} in any app. Heed did not send anything.`);
    else if (r.kind === "manual") setManualText(r.text);
    else if (r.kind === "shared") setNotice(`Share sheet opened for ${name}. Heed does not send SMS itself.`);
  }

  async function remove(id: string) {
    setError(null);
    try {
      await api(`/contacts/${id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the contact.");
    }
  }

  const onHeed = contacts?.filter((c) => c.onHeed) ?? [];
  const notOnHeed = contacts?.filter((c) => !c.onHeed) ?? [];

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title="Contacts" to="/home" />

      {!explained ? (
        <Explanation
          onPick={pickerOk ? () => void startPick() : null}
          onManual={() => {
            markExplained();
            navigate("/contacts/add");
          }}
        />
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {pickerOk && (
              <Button variant="outline" onClick={() => void startPick()} disabled={picking} icon={<ContactRound className="h-5 w-5" />} className="px-3">
                {picking ? "Opening…" : "Choose"}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => navigate("/contacts/add")}
              icon={<Search className="h-5 w-5" />}
              className={`px-3 ${pickerOk ? "" : "col-span-2"}`}
            >
              Add by number
            </Button>
          </div>

          <div className="mt-4 space-y-3">
            {error && <ErrorNote>{error}</ErrorNote>}
            {notice && <p className="rounded-xl bg-surface px-3 py-2 text-sm text-sage-ink" role="status">{notice}</p>}
          </div>

          {loadError && !contacts ? (
            <div className="mt-8 space-y-3">
              <ErrorNote>{loadError}</ErrorNote>
              <Button variant="outline" className="w-full" onClick={() => void load()}>Try again</Button>
            </div>
          ) : !contacts ? (
            <div className="mt-6"><SkeletonList label="Loading contacts" /></div>
          ) : contacts.length === 0 ? (
            <section className="flex flex-1 flex-col items-center justify-center text-center">
              <UserPlus className="h-10 w-10 text-orange" />
              <h2 className="mt-4 text-xl font-bold">No contacts yet</h2>
              <p className="mt-2 max-w-xs text-sm text-muted">
                Add the people you want to remind. Only the numbers you choose are checked.
              </p>
            </section>
          ) : (
            <>
              <section className="mt-6">
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">On Heed ({onHeed.length})</h2>
                {onHeed.length === 0 ? (
                  <p className="text-sm text-muted">None of your contacts use Heed yet. Invite them below.</p>
                ) : (
                  <ul className="space-y-2">
                    {onHeed.map((c) => <ContactRow key={c.id} contact={c} onRemove={() => remove(c.id)} />)}
                  </ul>
                )}
              </section>
              <section className="mt-6">
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted">Not on Heed ({notOnHeed.length})</h2>
                {notOnHeed.length === 0 ? (
                  <p className="text-sm text-muted">Everyone you added is on Heed.</p>
                ) : (
                  <ul className="space-y-2">
                    {notOnHeed.map((c) => (
                      <ContactRow key={c.id} contact={c} onInvite={() => void doInvite(c.name)} onRemove={() => remove(c.id)} />
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </>
      )}

      {review && <PickReview results={review} onSave={saveReviewed} onCancel={() => setReview(null)} />}

      {manualText && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="copy-title">
          <div className="w-full max-w-md rounded-3xl bg-ivory p-6 shadow-xl">
            <h2 id="copy-title" className="text-lg font-bold">Copy this invite</h2>
            <p className="mt-1 text-sm text-muted">This browser cannot share or copy automatically. Select the text and send it yourself.</p>
            <textarea readOnly value={manualText} onFocus={(e) => e.currentTarget.select()} className="mt-3 h-28 w-full rounded-xl border border-line bg-surface p-3 text-sm" />
            <Button className="mt-4 w-full" onClick={() => setManualText(null)}>Done</Button>
          </div>
        </div>
      )}
    </main>
  );
}
