import { t } from "../i18n";
/** Card-shaped placeholders shown while a list loads (announced once to screen readers). */
export function SkeletonList({ rows = 3, label = t("common.loading") }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={`${label}…`} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3" aria-hidden="true">
          <div className="skeleton h-9 w-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5" style={{ width: `${70 - i * 12}%` }} />
            <div className="skeleton h-3" style={{ width: `${45 + i * 8}%` }} />
          </div>
          <div className="skeleton h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** A single short line placeholder for small sections. */
export function SkeletonLine({ width = "60%" }: { width?: string }) {
  return <div className="skeleton h-3.5" style={{ width }} role="status" aria-label="Loading…" />;
}
