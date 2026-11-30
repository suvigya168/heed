import { ArrowRight } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api, type OtpIssued, type SmsMode } from "../api/client";
import Button from "../components/Button";
import { BackHeader, ErrorNote } from "../components/ui";
import { savePendingOtp } from "../lib/pendingOtp";
import { t } from "../i18n";

export default function Phone() {
  const navigate = useNavigate();
  const [country, setCountry] = useState("+91");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sms, setSms] = useState<{ smsMode: SmsMode; smsStatus: string; demoCodeOnScreen?: boolean } | null>(null);
  const [smsError, setSmsError] = useState(false);

  useEffect(() => {
    api<{ smsMode: SmsMode; smsStatus: string; demoCodeOnScreen?: boolean }>("/auth/config")
      .then(setSms)
      .catch(() => setSmsError(true));
  }, []);

  const digits = number.replace(/\D/g, "");
  const blocked = sms?.smsMode === "not_configured";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const raw = number.trim().startsWith("+") ? number.trim() : `${country.trim()}${digits}`;
    setBusy(true);
    try {
      const issued = await api<OtpIssued>("/auth/request-otp", { method: "POST", body: { phone: raw } });
      savePendingOtp(issued);
      navigate("/signup/otp");
    } catch (err) {
      if (err instanceof ApiError && err.code === "cooldown") {
        setError(t("err.cooldown", { s: err.body.retryAfterSec as number }));
      } else {
        setError(err instanceof Error ? err.message : t("phone.couldNotRequest"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title={t("phone.title")} to="/setup/permissions" />
      <p className="mt-4 text-muted">{t("phone.intro")}</p>

      <form className="mt-6 flex flex-1 flex-col" onSubmit={submit}>
        <div className="flex gap-3">
          <label htmlFor="cc" className="w-24">
            <span className="mb-1 block text-sm font-semibold">{t("phone.code")}</span>
            <input
              id="cc"
              value={country}
              onChange={(e) => setCountry(e.target.value.replace(/[^\d+]/g, "").slice(0, 5))}
              inputMode="tel"
              className="h-12 w-full rounded-xl border border-line bg-surface px-3 text-base outline-none focus:border-orange"
            />
          </label>
          <label htmlFor="num" className="flex-1">
            <span className="mb-1 block text-sm font-semibold">{t("common.mobileNumber")}</span>
            <input
              id="num"
              value={number}
              onChange={(e) => setNumber(e.target.value.slice(0, 20))}
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="98765 43210"
              autoFocus
              className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-orange"
            />
          </label>
        </div>

        <div className="mt-4 space-y-3">
          {sms?.smsMode === "demo" && (
            <p className="rounded-xl bg-peach/60 px-3 py-2 text-sm">
              {t(sms.demoCodeOnScreen === false ? "phone.demoNoteLog" : "phone.demoNote")}
            </p>
          )}
          {blocked && <ErrorNote>{t("phone.notConfigured")}</ErrorNote>}
          {smsError && <ErrorNote>{t("common.cannotReach")}</ErrorNote>}
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>

        <div className="flex-1" />
        <Button
          type="submit"
          className="mt-8 w-full"
          disabled={busy || blocked || digits.length < 6}
          icon={<ArrowRight className="order-last h-5 w-5 rtl:rotate-180" />}
        >
          {busy ? t("phone.requesting") : t("phone.getCode")}
        </Button>
      </form>
    </main>
  );
}
