import { AlertCircle, ChevronLeft, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { t } from "../i18n";

export function BackHeader({ title, to }: { title: string; to?: string }) {
  const navigate = useNavigate();
  return (
    <header className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => (to ? navigate(to) : navigate(-1))}
        className="-ms-2 rounded-full p-2 hover:bg-peach/40"
        aria-label={t("common.back")}
      >
        <ChevronLeft className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{title}</h1>
    </header>
  );
}

export function Spinner({ label = t("common.loading") }: { label?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted" role="status">
      <Loader2 className="h-8 w-8 animate-spin text-orange" />
      <span>{label}…</span>
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-danger-bg px-3 py-2 text-sm text-danger-ink" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-peach px-2 py-0.5 text-xs font-semibold text-orange-dark">
      {t("common.demoAccount")}
    </span>
  );
}

/** The unmistakable demo-mode strip shown wherever a demo OTP is involved. */
export function DemoBanner({ children }: { children?: ReactNode }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-orange bg-peach/60 px-4 py-3" role="note">
      <p className="text-sm font-extrabold tracking-wide text-orange-dark">{t("common.demoMode")}</p>
      {children && <div className="mt-1 text-sm text-charcoal">{children}</div>}
    </div>
  );
}

export function Avatar({ name, size = 44 }: { name: string | null; size?: number }) {
  const initial = (name ?? "?").trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-peach font-bold text-orange-dark"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  inputMode?: "text" | "tel" | "numeric";
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  className?: string;
  id: string;
}) {
  return (
    <label htmlFor={props.id} className={`block ${props.className ?? ""}`}>
      <span className="mb-1 block text-sm font-semibold">{props.label}</span>
      <input
        id={props.id}
        type={props.type ?? "text"}
        inputMode={props.inputMode}
        autoComplete={props.autoComplete}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        autoFocus={props.autoFocus}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-base outline-none focus:border-orange"
      />
    </label>
  );
}

export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
