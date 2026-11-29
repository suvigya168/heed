import { CheckCircle2, Search, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Contact, type LookupResult } from "../api/client";
import Button from "../components/Button";
import { BackHeader, ErrorNote, TextField, formatPhone } from "../components/ui";
import { t } from "../i18n";

/** Manual entry plus exact-number lookup (no partial search). */
export default function AddContact() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [result, setResult] = useState<LookupResult | null>(null);
  const [busy, setBusy] = useState<"lookup" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function lookup(e: FormEvent) {
    e.preventDefault();
    setBusy("lookup");
    setError(null);
    setResult(null);
    try {
      const r = await api<LookupResult>(`/users/lookup?phone=${encodeURIComponent(phone.trim())}`);
      setResult(r);
      if (r.user?.displayName && !name.trim()) setName(r.user.displayName);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("add.lookupError"));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!result) return;
    setBusy("save");
    setError(null);
    try {
      await api<{ saved: Contact[] }>("/contacts", {
        method: "POST",
        body: { contacts: [{ name: name.trim(), phone: result.phone }] },
      });
      navigate("/contacts", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("add.saveError"));
      setBusy(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <BackHeader title={t("contacts.addByNumber")} to="/contacts" />
      <p className="mt-4 text-muted">{t("add.intro")}</p>

      <form className="mt-5 flex items-end gap-2" onSubmit={lookup}>
        <TextField
          id="lookup-phone"
          label={t("common.mobileNumber")}
          value={phone}
          onChange={(v) => {
            setPhone(v.slice(0, 20));
            setResult(null);
          }}
          inputMode="tel"
          placeholder="98765 43210"
          autoFocus
          className="flex-1"
        />
        <Button type="submit" disabled={busy !== null || phone.replace(/\D/g, "").length < 6} icon={<Search className="h-5 w-5" />} className="px-4">
          {busy === "lookup" ? "…" : t("add.check")}
        </Button>
      </form>

      <div className="mt-4 space-y-3">{error && <ErrorNote>{error}</ErrorNote>}</div>

      {result && (
        <section className="mt-2 flex flex-1 flex-col">
          {result.self ? (
            <ErrorNote>{t("err.own_number")}</ErrorNote>
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                {result.onHeed ? <CheckCircle2 className="h-7 w-7 text-sage-ink" /> : <UserRound className="h-7 w-7 text-muted" />}
                <div>
                  <p className="font-semibold">{formatPhone(result.phone)}</p>
                  <p className="text-sm text-muted">
                    {result.onHeed
                      ? result.user?.displayName ? t("contacts.onHeedAs", { name: result.user.displayName }) : t("contacts.onHeedShort")
                      : t("add.notOnHeed")}
                  </p>
                </div>
              </div>
              <TextField id="contact-name" label={t("add.saveAs")} value={name} onChange={setName} maxLength={60} placeholder={t("common.name")} className="mt-5" />
              <div className="flex-1" />
              <Button className="mt-8 w-full" onClick={() => void save()} disabled={busy !== null || !name.trim()}>
                {busy === "save" ? t("common.saving") : t("add.save")}
              </Button>
            </>
          )}
        </section>
      )}
    </main>
  );
}
