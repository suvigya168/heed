import { ArrowRight, Calendar, Check, CheckCircle2, ChevronLeft, Keyboard, Mic, Pencil, Square, Timer, User } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, api, type Contact, type Reminder } from "../api/client";
import Button from "../components/Button";
import Player from "../components/Player";
import Recorder from "../components/Recorder";
import { ErrorNote, Spinner, TextField } from "../components/ui";
import { clearDraft, emptyDraft, loadDraft, saveDraft, type Draft } from "../lib/draft";
import { formatDuration, formatWhen, mmss } from "../lib/format";
import { MIN_LEAD_MS, parseCommand, resolveWhen, type ContactOption, type PersonResult, type WhenResult } from "../lib/parser";
import { useObjectUrl } from "../lib/objectUrl";
import type { Recording } from "../lib/recorder";
import { SpeechSession, getRecognitionCtor, type SpeechErrorKind, type SpeechLang } from "../lib/speech";
import { langInfo, reminderTitle, t } from "../i18n";

type Step = 1 | 2 | 3 | "done";

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function dateInput(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function timeInput(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function whenLabel(w: Draft["when"]): string {
  if (!w) return "";
  if (w.kind === "relative") return t("new.inDuration", { duration: formatDuration(w.offsetMs) });
  return formatWhen(w.at);
}

function whenValid(w: Draft["when"], now: number): boolean {
  if (!w) return false;
  if (w.kind === "relative") return w.offsetMs >= MIN_LEAD_MS;
  return w.at - now >= MIN_LEAD_MS;
}

function StepDots({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flex items-center gap-2" aria-label={t("new.step", { n: step })}>
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${
            n === step ? "bg-accent text-on-accent" : n < step ? "bg-success text-white" : "bg-surface text-muted"
          }`}
        >
          {n < step ? <Check className="h-4 w-4" /> : n}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1: Say who and when                                             */
/* ------------------------------------------------------------------ */

function SayWhoAndWhen(props: {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  contacts: ContactOption[];
  autoListen: boolean;
  onNext: () => void;
}) {
  const { draft, update, contacts } = props;
  const navigate = useNavigate();
  const [listening, setListening] = useState(false);
  const [live, setLive] = useState("");
  const [speechError, setSpeechError] = useState<{ kind: SpeechErrorKind; message: string } | null>(null);
  const [personIssue, setPersonIssue] = useState<PersonResult | null>(null);
  const [whenIssue, setWhenIssue] = useState<WhenResult | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [pickingPerson, setPickingPerson] = useState(false);
  const [now, setNow] = useState(Date.now());
  const session = useRef<SpeechSession | null>(null);
  const supported = getRecognitionCtor() !== null;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Leaving the screen stops listening.
  useEffect(() => () => session.current?.abort(), []);

  /** Applies a transcript. Only fills in what was understood; never erases earlier choices. */
  const applyTranscript = useCallback(
    (text: string) => {
      const parsed = parseCommand(text, contacts, Date.now());
      const patch: Partial<Draft> = { transcript: text };
      if (parsed.person.kind === "match") {
        patch.recipient = parsed.person.contact;
        setPersonIssue(null);
      } else {
        setPersonIssue(parsed.person);
      }
      if (parsed.when.kind === "at" || parsed.when.kind === "relative") {
        patch.when = parsed.when;
        setWhenIssue(parsed.when.kind === "at" && parsed.when.assumed ? parsed.when : null);
      } else {
        setWhenIssue(parsed.when);
      }
      if (!draft.titleEdited && parsed.titleFromSpeech) patch.title = parsed.title;
      update(patch);
    },
    [contacts, draft.titleEdited, update],
  );

  const startListening = useCallback(() => {
    if (listening) return;
    setSpeechError(null);
    setLive("");
    const s = new SpeechSession(getRecognitionCtor(), draft.lang, {
      onTranscript: (t) => setLive(t),
      onError: (kind, message) => {
        setSpeechError({ kind, message });
        if (kind === "unsupported") setShowForm(true); // straight to the form
      },
      onEnd: (t) => {
        setListening(false);
        session.current = null;
        if (t) applyTranscript(t);
      },
    });
    session.current = s;
    if (s.start()) setListening(true);
  }, [listening, draft.lang, applyTranscript]);

  // Arriving from the mic button: start listening straight away (or go to the form if voice is unavailable).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!props.autoListen || autoStarted.current) return;
    autoStarted.current = true;
    if (supported) startListening();
    else {
      setShowForm(true);
      setSpeechError({ kind: "unsupported", message: t("speech.unsupported") });
    }
  }, [props.autoListen, supported, startListening]);

  const shownTranscript = listening ? live : draft.transcript;
  const canContinue = !!draft.recipient && whenValid(draft.when, now);

  // Typed form values, prefilled from whatever is in the draft.
  const formAt = draft.when ? (draft.when.kind === "at" ? draft.when.at : now + draft.when.offsetMs) : now + 60 * 60_000;
  const [formDate, setFormDate] = useState(dateInput(formAt));
  const [formTime, setFormTime] = useState(timeInput(formAt));
  const [formError, setFormError] = useState<string | null>(null);
  useEffect(() => {
    if (!showForm) return;
    setFormDate(dateInput(formAt));
    setFormTime(timeInput(formAt));
    // Only when the form opens or the draft time changes from elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm, draft.when]);

  function applyFormTime(date: string, time: string) {
    setFormDate(date);
    setFormTime(time);
    const at = new Date(`${date}T${time}`).getTime();
    if (!Number.isFinite(at)) return setFormError(t("new.pickDateTime"));
    if (at - Date.now() < MIN_LEAD_MS) return setFormError(t("new.pickLater"));
    setFormError(null);
    setWhenIssue(null);
    update({ when: { kind: "at", at, assumed: false, dayGiven: true } });
  }

  function choosePerson(c: ContactOption) {
    update({ recipient: c });
    setPersonIssue(null);
    setPickingPerson(false);
  }

  const whenIssueText = (() => {
    if (!whenIssue) return null;
    switch (whenIssue.kind) {
      case "at":
        return t("new.assumed", { time: new Date(whenIssue.at).toLocaleTimeString(langInfo().bcp47, { hour: "numeric", minute: "2-digit", numberingSystem: "latn" }) });
      case "past":
        return t("new.pastPick", { when: formatWhen(whenIssue.at) });
      case "too_soon":
        return t("new.tooSoon");
      case "need_time":
        return t("new.needTime");
      case "none":
        return draft.transcript ? t("new.noWhen") : null;
      default:
        return null;
    }
  })();

  const personIssueText = (() => {
    if (!personIssue) return null;
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    if (personIssue.kind === "ambiguous") return personIssue.heard ? t("new.whichOne", { name: cap(personIssue.heard) }) : t("new.whichOneGeneric");
    if (personIssue.kind === "unknown") return t("new.unknownName", { name: cap(personIssue.heard) });
    if (personIssue.kind === "none" && !draft.recipient) return t("new.whoFor");
    return null;
  })();
  const personOptions = personIssue?.kind === "ambiguous" ? personIssue.options : contacts;

  return (
    <section className="flex flex-1 flex-col">
      <h1 className="mt-5 text-2xl font-bold">{t("new.sayTitle")}</h1>

      <div className="mt-4 flex gap-2" role="group" aria-label={t("new.voiceLanguage")}>
        {(
          [
            ["en-IN", "English"],
            ["hi-IN", "हिंदी"],
          ] as [SpeechLang, string][]
        ).map(([code, label]) => (
          <button
            key={code}
            type="button"
            disabled={listening}
            onClick={() => update({ lang: code })}
            aria-pressed={draft.lang === code}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
              draft.lang === code ? "border-orange bg-peach text-orange-dark" : "border-line bg-surface"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-col items-center">
        <button
          type="button"
          onClick={() => (listening ? session.current?.stop() : startListening())}
          className={`flex h-24 w-24 items-center justify-center rounded-full text-white shadow-lg ${listening ? "bg-accent" : "bg-orange"} ${
            listening ? "ring-8 ring-peach" : ""
          }`}
          aria-label={listening ? t("new.stopListening") : t("new.startListening")}
        >
          {listening ? <Square className="h-9 w-9" fill="currentColor" /> : <Mic className="h-10 w-10" />}
        </button>
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {listening ? t("new.listening") : supported ? t("new.hint") : t("new.voiceUnavailableShort")}
        </p>
        {shownTranscript && (
          <p className="mt-3 text-center text-lg font-semibold" data-testid="transcript">
            “{shownTranscript}”
          </p>
        )}
      </div>

      {speechError && (
        <div className="mt-4 space-y-2">
          <ErrorNote>{speechError.message}</ErrorNote>
          <div className="flex gap-2">
            {speechError.kind !== "unsupported" && (
              <Button variant="outline" className="min-h-10 px-4 text-sm" onClick={startListening}>
                {t("common.tryAgain")}
              </Button>
            )}
            {speechError.kind === "language" && (
              <Button
                variant="outline"
                className="min-h-10 px-4 text-sm"
                onClick={() => {
                  update({ lang: "en-IN" });
                  setSpeechError(null);
                }}
              >
                {t("new.useEnglish")}
              </Button>
            )}
            <Button variant="outline" className="min-h-10 px-4 text-sm" onClick={() => setShowForm(true)}>
              {t("common.typeInstead")}
            </Button>
          </div>
        </div>
      )}

      {/* Chips: what was understood so far. Each can be edited. */}
      <div className="mt-5 space-y-2">
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
          <User className="h-5 w-5 text-muted" />
          <span className="text-sm text-muted">{t("new.to")}</span>
          <span className="flex-1 truncate font-semibold">{draft.recipient?.name ?? t("common.notYet")}</span>
          <button type="button" onClick={() => setPickingPerson((v) => !v)} className="rounded-full p-1.5 hover:bg-peach/40" aria-label={t("new.editWho")}>
            <Pencil className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
          <Calendar className="h-5 w-5 text-muted" />
          <span className="text-sm text-muted">{t("new.when")}</span>
          <span className="flex-1 truncate font-semibold">{whenLabel(draft.when) || t("common.notYet")}</span>
          <button type="button" onClick={() => setShowForm((v) => !v)} className="rounded-full p-1.5 hover:bg-peach/40" aria-label={t("new.editWhen")}>
            <Pencil className="h-4 w-4" />
          </button>
        </div>
        {draft.when && !whenValid(draft.when, now) && <ErrorNote>{t("new.passed")}</ErrorNote>}
      </div>

      {(personIssueText || pickingPerson) && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold">{pickingPerson && !personIssueText ? t("new.whoFor") : personIssueText}</p>
          <div className="flex flex-wrap gap-2">
            {personOptions.map((c) => (
              <button
                key={c.userId}
                type="button"
                onClick={() => choosePerson(c)}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                  draft.recipient?.userId === c.userId ? "border-orange bg-peach" : "border-line bg-surface"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => navigate("/contacts")} className="mt-2 text-sm font-semibold text-orange-dark underline">
            {t("new.addToContacts")}
          </button>
        </div>
      )}

      {whenIssueText && (
        <p className="mt-4 rounded-xl bg-peach/60 px-3 py-2 text-sm" role="status">
          {whenIssueText}
        </p>
      )}

      {showForm && (
        <div className="mt-4 space-y-3 rounded-2xl border border-line bg-surface p-4">
          <label htmlFor="nr-to" className="block">
            <span className="mb-1 block text-sm font-semibold">{t("new.to")}</span>
            <select
              id="nr-to"
              value={draft.recipient?.userId ?? ""}
              onChange={(e) => {
                const c = contacts.find((x) => x.userId === e.target.value);
                if (c) choosePerson(c);
              }}
              className="h-12 w-full rounded-xl border border-line bg-surface px-3"
            >
              <option value="" disabled>
                {t("new.chooseContact")}
              </option>
              {contacts.map((c) => (
                <option key={c.userId} value={c.userId}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label htmlFor="nr-date" className="block">
              <span className="mb-1 block text-sm font-semibold">{t("new.date")}</span>
              <input id="nr-date" type="date" value={formDate} onChange={(e) => applyFormTime(e.target.value, formTime)} className="h-12 w-full rounded-xl border border-line px-3" />
            </label>
            <label htmlFor="nr-time" className="block">
              <span className="mb-1 block text-sm font-semibold">{t("new.time")}</span>
              <input id="nr-time" type="time" value={formTime} onChange={(e) => applyFormTime(formDate, e.target.value)} className="h-12 w-full rounded-xl border border-line px-3" />
            </label>
          </div>
          {formError && <ErrorNote>{formError}</ErrorNote>}
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Button variant="outline" onClick={() => setShowForm((v) => !v)} icon={<Keyboard className="h-5 w-5" />} className="px-3">
          {showForm ? t("new.hideForm") : t("common.typeInstead")}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            update({ when: { kind: "relative", offsetMs: MIN_LEAD_MS } });
            setWhenIssue(null);
          }}
          icon={<Timer className="h-5 w-5" />}
          className="px-3"
        >
          {t("new.in10")}
        </Button>
      </div>

      <div className="flex-1" />
      <Button className="mt-8 w-full" disabled={!canContinue || listening} onClick={props.onNext} icon={<ArrowRight className="order-last h-5 w-5 rtl:rotate-180" />}>
        {t("new.next")}
      </Button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                               */
/* ------------------------------------------------------------------ */

/**
 * The preview on Review & Schedule. It plays the recording from a URL of its own: the
 * Recorder's preview URL is revoked when step 2 unmounts, so reusing it here fails.
 */
export function ReviewPlayer({ recording }: { recording: Recording }) {
  const url = useObjectUrl(recording.blob);
  if (!url) return null;
  return <Player src={url} durationMs={recording.durationMs} requireFullListen={false} />;
}

export default function NewReminder() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [step, setStep] = useState<Step>(1);
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [contacts, setContacts] = useState<ContactOption[] | null>(null);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<{ message: string; fixTime: boolean } | null>(null);
  const [created, setCreated] = useState<Reminder | null>(null);
  const autoListen = useMemo(() => params.get("listen") === "1", [params]);

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((d) => {
      const n = { ...d, ...patch };
      saveDraft(n);
      return n;
    });
  }, []);

  const loadContacts = useCallback(() => {
    setContactsError(null);
    api<{ contacts: Contact[] }>("/contacts")
      .then((r) => setContacts(r.contacts.filter((c) => c.onHeed && c.user).map((c) => ({ userId: c.user!.id, name: c.name }))))
      .catch((e) => setContactsError(e instanceof Error ? e.message : t("home.contactsError")));
  }, []);
  useEffect(loadContacts, [loadContacts]);

  // A draft recipient who is no longer an On Heed contact is dropped (never sent to blindly).
  useEffect(() => {
    if (contacts && draft.recipient && !contacts.some((c) => c.userId === draft.recipient!.userId)) update({ recipient: null });
  }, [contacts, draft.recipient, update]);

  // Opened from a contact's History (/new?to=<userId>): prefill that contact, once.
  const prefilled = useRef(false);
  useEffect(() => {
    const to = params.get("to");
    if (prefilled.current || !to || !contacts) return;
    prefilled.current = true;
    const c = contacts.find((x) => x.userId === to);
    if (c) update({ recipient: c });
  }, [contacts, params, update]);

  async function schedule() {
    if (!recording || !draft.recipient || !draft.when) return;
    const scheduledAt = resolveWhen(draft.when, Date.now());
    if (scheduledAt === null || scheduledAt - Date.now() < MIN_LEAD_MS) {
      setSendError({ message: t("err.time_passed"), fixTime: true });
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const form = new FormData();
      form.append("recipientId", draft.recipient.userId);
      form.append("title", draft.title.trim()); // blank = server default, shown in each viewer's language
      form.append("scheduledAt", String(scheduledAt));
      form.append("mimeType", recording.mimeType);
      form.append("durationMs", String(recording.durationMs));
      form.append("clientRequestId", draft.requestId);
      form.append("audio", recording.blob, "recording");
      const res = await api<{ reminder: Reminder }>("/reminders", { form });
      setCreated(res.reminder);
      clearDraft();
      setStep("done");
    } catch (e) {
      if (e instanceof ApiError && e.code === "duplicate") {
        // Already created by an earlier tap: show it as done, never create a second one.
        clearDraft();
        setStep("done");
        return;
      }
      const code = e instanceof ApiError ? e.code : "";
      setSendError({
        message: e instanceof Error ? e.message : t("new.scheduleError"),
        fixTime: code === "time_passed" || code === "time_too_far" || code === "invalid_time",
      });
    } finally {
      setSending(false);
    }
  }

  function back() {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
    else navigate("/home");
  }

  if (step === "done") {
    const who = created?.recipient.displayName ?? draft.recipient?.name ?? "them";
    return (
      <main className="flex flex-1 flex-col items-center px-6 pb-8 pt-16 text-center">
        <CheckCircle2 className="pop-in h-20 w-20 text-sage-ink" />
        <h1 className="rise-in mt-5 text-3xl font-extrabold">Scheduled</h1>
        {created ? (
          <p className="mt-3 text-lg">
            {t("new.scheduledBody", { title: reminderTitle(created.title), name: draft.recipient?.name ?? who, when: formatWhen(created.scheduledAt) })}
          </p>
        ) : (
          <p className="mt-3 text-lg">{t("new.alreadyScheduled")}</p>
        )}
        <p className="mt-4 max-w-xs text-sm text-muted">
          {t("new.deliveryNote")}
        </p>
        <div className="flex-1" />
        <Button className="mt-10 w-full" onClick={() => navigate("/history", { replace: true })}>
          {t("common.done")}
        </Button>
        <Button
          variant="ghost"
          className="mt-2 w-full"
          onClick={() => {
            setDraft(emptyDraft());
            setRecording(null);
            setCreated(null);
            setStep(1);
          }}
        >
          {t("new.another")}
        </Button>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <header className="flex items-center justify-between">
        <button type="button" onClick={back} className="-ms-2 rounded-full p-2 hover:bg-peach/40" aria-label={t("common.back")}>
          <ChevronLeft className="h-6 w-6 rtl:rotate-180" />
        </button>
        <StepDots step={step} />
        <span className="w-10" />
      </header>

      {contactsError ? (
        <div className="mt-8 space-y-3">
          <ErrorNote>{contactsError}</ErrorNote>
          <Button variant="outline" onClick={loadContacts}>
            {t("common.tryAgain")}
          </Button>
        </div>
      ) : !contacts ? (
        <Spinner label={t("contacts.loading")} />
      ) : contacts.length === 0 ? (
        <section className="flex flex-1 flex-col items-center justify-center text-center">
          <User className="h-10 w-10 text-orange" />
          <h1 className="mt-4 text-xl font-bold">{t("new.addFirst")}</h1>
          <p className="mt-2 max-w-xs text-sm text-muted">{t("new.addFirstBody")}</p>
          <Button className="mt-6" onClick={() => navigate("/contacts")}>
            {t("new.openContacts")}
          </Button>
        </section>
      ) : step === 1 ? (
        <SayWhoAndWhen draft={draft} update={update} contacts={contacts} autoListen={autoListen} onNext={() => setStep(2)} />
      ) : step === 2 ? (
        <section className="flex flex-1 flex-col">
          <h1 className="mt-5 text-2xl font-bold">{t("new.recordTitle")}</h1>
          <p className="mt-1 text-sm text-muted">
            {t("new.forWhen", { name: draft.recipient?.name ?? "", when: whenLabel(draft.when) })}
          </p>
          <div className="mt-5">
            <Recorder onChange={setRecording} />
          </div>
          <div className="flex-1" />
          <Button className="mt-8 w-full" disabled={!recording} onClick={() => setStep(3)} icon={<ArrowRight className="order-last h-5 w-5 rtl:rotate-180" />}>
            {t("new.next")}
          </Button>
        </section>
      ) : (
        <section className="flex flex-1 flex-col">
          <h1 className="mt-5 text-2xl font-bold">{t("new.reviewTitle")}</h1>
          <div className="mt-5 space-y-3 rounded-3xl border border-line bg-surface p-5">
            <div className="flex items-start gap-3">
              <User className="mt-0.5 h-5 w-5 text-muted" />
              <div>
                <p className="text-xs text-muted">{t("new.to")}</p>
                <p className="font-semibold">{draft.recipient?.name}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-5 w-5 text-muted" />
              <div>
                <p className="text-xs text-muted">{t("new.when")}</p>
                <p className="font-semibold">
                  {whenLabel(draft.when)}
                  {draft.when?.kind === "relative" && <span className="font-normal text-muted"> {t("new.fromTap")}</span>}
                </p>
              </div>
            </div>
            {recording && (
              <div>
                <p className="mb-2 text-xs text-muted">{t("new.message", { length: mmss(recording.durationMs) })}</p>
                <ReviewPlayer recording={recording} />
              </div>
            )}
            <TextField
              id="nr-title"
              label={t("new.title")}
              value={draft.title}
              onChange={(v) => update({ title: v.slice(0, 80), titleEdited: true })}
              placeholder={t("new.defaultTitle")}
              maxLength={80}
            />
          </div>
          <Button variant="ghost" className="mt-3" onClick={() => setStep(1)} icon={<Pencil className="h-4 w-4" />}>
            {t("new.editDetails")}
          </Button>
          {sendError && (
            <div className="mt-3 space-y-2">
              <ErrorNote>{sendError.message}</ErrorNote>
              {sendError.fixTime && (
                <Button variant="outline" onClick={() => setStep(1)}>
                  {t("new.changeTime")}
                </Button>
              )}
            </div>
          )}
          <div className="flex-1" />
          <Button className="mt-8 w-full" disabled={sending || !recording} onClick={() => void schedule()} icon={<ArrowRight className="order-last h-5 w-5 rtl:rotate-180" />}>
            {sending ? t("new.scheduling") : t("new.schedule")}
          </Button>
        </section>
      )}
    </main>
  );
}

