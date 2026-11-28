import { ArrowDownLeft, ArrowUpRight, Mic } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Reminder } from "../api/client";
import BottomBar from "../components/BottomBar";
import Button from "../components/Button";
import StatusChip from "../components/StatusChip";
import { BackHeader, ErrorNote, Spinner } from "../components/ui";
import { formatWhen, mmss } from "../lib/format";

type Tab = "all" | "sent" | "received";

/** Simple history list (the full per-contact History and Reminder Detail come later). */
export default function History() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("all");
  const [items, setItems] = useState<Reminder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const q = tab === "all" ? "" : `?role=${tab}`;
      const res = await api<{ reminders: Reminder[] }>(`/reminders${q}`);
      setItems(res.reminders);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load history.");
    }
  }, [tab]);

  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);

  // Keep statuses in sync while this screen is open.
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.addEventListener("reminder.updated", () => void load());
    es.addEventListener("reminder.due", () => void load());
    return () => es.close();
  }, [load]);

  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <BackHeader title="History" to="/home" />
      <div className="mt-4 flex gap-2" role="tablist">
        {(["all", "sent", "received"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${tab === t ? "bg-orange text-white" : "bg-white text-charcoal"}`}
          >
            {t}
          </button>
        ))}
      </div>

      <section className="mt-4 flex flex-1 flex-col">
        {error ? (
          <div className="space-y-3">
            <ErrorNote>{error}</ErrorNote>
            <Button variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : !items ? (
          <Spinner label="Loading history" />
        ) : items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-peach">
              <Mic className="h-9 w-9 text-orange" />
            </div>
            <h2 className="mt-5 text-xl font-bold">No reminders yet</h2>
            <p className="mt-2 max-w-xs text-sm text-muted">Record a voice reminder to get started.</p>
            <Button className="mt-6" onClick={() => navigate("/new")} icon={<Mic className="h-5 w-5" />}>
              New Reminder
            </Button>
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${r.role === "sent" ? "bg-peach" : "bg-sage/30"}`}>
                  {r.role === "sent" ? <ArrowUpRight className="h-5 w-5 text-orange-dark" /> : <ArrowDownLeft className="h-5 w-5 text-[#3d5232]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.title}</p>
                  <p className="truncate text-xs text-muted">
                    {r.role === "sent" ? `To ${r.recipient.displayName ?? "contact"}` : `From ${r.sender.displayName ?? "contact"}`} · {formatWhen(r.scheduledAt)} ·{" "}
                    {mmss(r.durationMs)}
                  </p>
                </div>
                <StatusChip status={r.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <BottomBar />
    </main>
  );
}
