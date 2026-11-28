import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ApiError, api, type OtpIssued, type SelfUser } from "../api/client";
import Button from "../components/Button";
import { BackHeader, DemoBanner, ErrorNote, formatPhone } from "../components/ui";
import { clearPendingOtp, loadPendingOtp, savePendingOtp, type PendingOtp } from "../lib/pendingOtp";
import { useAuth } from "../state/auth";

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function Otp() {
  const navigate = useNavigate();
  const auth = useAuth();
  const [pending, setPending] = useState<PendingOtp | null>(loadPendingOtp);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; needsNew: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const now = useNow();
  const submitted = useRef("");

  const local = (serverTime: number) => serverTime + (pending?.offsetMs ?? 0);
  const expiresIn = pending ? local(pending.expiresAt) - now : 0;
  const resendIn = pending ? local(pending.resendAt) - now : 0;
  const expired = expiresIn <= 0;

  async function verify(value: string) {
    if (!pending || busy || submitted.current === value) return;
    submitted.current = value;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: SelfUser; needsProfile: boolean }>("/auth/verify-otp", {
        method: "POST",
        body: { phone: pending.phone, code: value },
      });
      clearPendingOtp();
      auth.setSignedIn(res.user, res.needsProfile);
      navigate(res.needsProfile ? "/signup/profile" : "/home", { replace: true });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError({
        message: err instanceof Error ? err.message : "Could not check the code.",
        needsNew: ["otp_locked", "otp_expired", "otp_missing"].includes(code),
      });
      submitted.current = "";
    } finally {
      setBusy(false);
    }
  }

  // Submit automatically once all 6 digits are in.
  useEffect(() => {
    if (code.length === 6) void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function resend() {
    if (!pending) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const issued = await api<OtpIssued>("/auth/request-otp", { method: "POST", body: { phone: pending.phone } });
      setPending(savePendingOtp(issued));
      setCode("");
      submitted.current = "";
      setNotice(issued.delivery === "demo" ? "A new demo code was created. No SMS was sent." : "A new code was sent by SMS.");
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : "Could not request a new code.", needsNew: false });
    } finally {
      setBusy(false);
    }
  }

  if (!pending) return <Navigate to="/signup/phone" replace />;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void verify(code);
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title="Enter the code" to="/signup/phone" />
      <p className="mt-4 text-muted">
        {pending.delivery === "demo" ? "Code for " : "We sent a 6-digit code to "}
        <strong className="text-charcoal">{formatPhone(pending.phone)}</strong>
      </p>

      {pending.delivery === "demo" && pending.demoCode && (
        <div className="mt-4">
          <DemoBanner>
            Your demo code is{" "}
            <strong className="font-mono text-lg tracking-[0.3em]" data-testid="demo-code">
              {pending.demoCode}
            </strong>
            . It is also printed in the server log. This account will be marked as a demo account.
          </DemoBanner>
        </div>
      )}

      <form className="mt-6 flex flex-1 flex-col" onSubmit={onSubmit}>
        <label htmlFor="otp" className="block">
          <span className="mb-1 block text-sm font-semibold">6-digit code</span>
          <input
            id="otp"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            className="h-14 w-full rounded-xl border border-line bg-surface px-4 text-center font-mono text-2xl tracking-[0.5em] outline-none focus:border-orange"
          />
        </label>
        <p className={`mt-2 text-sm ${expired ? "text-danger-ink" : "text-muted"}`}>
          {expired ? "This code has expired. Request a new one." : `Code expires in ${mmss(expiresIn)}`}
        </p>

        <div className="mt-4 space-y-3">
          {error && <ErrorNote>{error.message}</ErrorNote>}
          {notice && <p className="text-sm text-sage-ink">{notice}</p>}
        </div>

        <div className="flex-1" />
        <Button type="submit" className="mt-8 w-full" disabled={busy || code.length !== 6 || expired}>
          {busy ? "Checking…" : "Verify"}
        </Button>
        <Button
          variant={error?.needsNew || expired ? "outline" : "ghost"}
          className="mt-3 w-full"
          onClick={() => void resend()}
          disabled={busy || resendIn > 0}
        >
          {resendIn > 0 ? `Resend code in ${Math.ceil(resendIn / 1000)}s` : "Request a new code"}
        </Button>
      </form>
    </main>
  );
}
