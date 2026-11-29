import type { ReminderStatus } from "../api/client";
import { t } from "../i18n";

/**
 * Status chip. Colours come from CSS variables (--chip-<status>-bg / -fg) in
 * index.css, with a light and a dark set; both pass WCAG AA contrast (tested).
 */
export default function StatusChip({ status }: { status: ReminderStatus }) {
  return (
    <span className={`status-chip chip-${status.toLowerCase()} inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold`}>{t(`status.${status}`)}</span>
  );
}
