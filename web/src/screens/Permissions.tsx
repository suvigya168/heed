import { Bell, Check, ChevronLeft, Info, Mic, Volume2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import Button from "../components/Button";
import {
  enableSound,
  queryMicrophone,
  queryNotifications,
  querySound,
  requestMicrophone,
  requestNotifications,
  type PermState,
} from "../lib/permissions";
import { useAuth } from "../state/auth";
import { pushCapability } from "../lib/push";

const BLOCKED_HELP = "Blocked. Tap the lock icon in the address bar to allow it.";

function stateText(state: PermState, unsupported: string): string | null {
  switch (state) {
    case "granted":
      return "Allowed";
    case "denied":
      return BLOCKED_HELP;
    case "unsupported":
      return unsupported;
    case "error":
      return "Something went wrong. Tap to try again.";
    default:
      return null;
  }
}

function PermissionRow(props: {
  icon: ReactNode;
  title: string;
  description: string;
  state: PermState;
  unsupportedText: string;
  busy: boolean;
  onRequest: () => void;
}) {
  const { icon, title, description, state, unsupportedText, busy, onRequest } = props;
  const done = state === "granted";
  const status = stateText(state, unsupportedText);
  const tone = state === "granted" ? "text-sage-ink" : state === "unknown" ? "text-muted" : "text-orange-dark";
  return (
    <button
      type="button"
      onClick={onRequest}
      disabled={busy || done || state === "unsupported"}
      aria-pressed={done}
      className="flex w-full items-start gap-4 rounded-2xl border border-line bg-surface p-4 text-left disabled:cursor-default"
    >
      <span className="mt-0.5 text-charcoal">{icon}</span>
      <span className="flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{description}</span>
        {status && <span className={`mt-1 block text-sm font-medium ${tone}`}>{status}</span>}
      </span>
      <span
        className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-md border-2 ${
          done ? "border-success bg-success text-white" : "border-charcoal/40"
        }`}
        aria-hidden="true"
      >
        {done && <Check className="h-4 w-4" strokeWidth={3} />}
      </span>
    </button>
  );
}

export default function Permissions() {
  const navigate = useNavigate();
  const auth = useAuth();
  const [mic, setMic] = useState<PermState>("unknown");
  // On plain HTTP (e.g. a LAN address) push can never work: say so up front instead of offering a prompt that fails.
  const [notif, setNotif] = useState<PermState>(() => (pushCapability() === "ok" ? queryNotifications() : "unsupported"));
  const [sound, setSound] = useState<PermState>(querySound);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    void queryMicrophone().then(setMic);
  }, []);

  async function run(key: string, fn: () => Promise<PermState>, set: (s: PermState) => void) {
    setBusy(key);
    try {
      set(await fn());
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="-ml-2 rounded-full p-2 hover:bg-peach/40"
          aria-label="Back"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <h1 className="text-xl font-bold">Set up Heed</h1>
      </header>
      <p className="mt-4 text-muted">Allow a few permissions to get the best experience.</p>

      <div className="mt-6 flex flex-col gap-3">
        <PermissionRow
          icon={<Mic className="h-6 w-6" />}
          title="Microphone"
          description="Record voice reminders and speak commands."
          state={mic}
          unsupportedText="Not available here. Open Heed over HTTPS or on localhost. You can still type instead."
          busy={busy !== null}
          onRequest={() => run("mic", requestMicrophone, setMic)}
        />
        <PermissionRow
          icon={<Bell className="h-6 w-6" />}
          title="Notifications"
          description="Alert you when a reminder arrives."
          state={notif}
          unsupportedText={pushCapability() === "insecure" ? "Push needs HTTPS or localhost. You will see reminders when you open Heed." : "This browser does not support notifications. You will see reminders when you open Heed."}
          busy={busy !== null}
          onRequest={() => run("notif", requestNotifications, setNotif)}
        />
        <PermissionRow
          icon={<Volume2 className="h-6 w-6" />}
          title="Sound"
          description="Play incoming reminders and voice notes."
          state={sound}
          unsupportedText="This browser cannot play app sounds."
          busy={busy !== null}
          onRequest={() => run("sound", enableSound, setSound)}
        />
      </div>

      <div className="flex-1" />

      <Button className="mt-8 w-full" onClick={() => navigate(auth.state.status === "signedIn" ? "/home" : "/signup/phone")}>
        Continue
      </Button>
      <p className="mt-4 flex items-start gap-2 text-sm text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        You can enable these later from your browser settings.
      </p>
    </main>
  );
}
