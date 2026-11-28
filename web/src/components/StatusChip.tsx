import type { ReminderStatus } from "../api/client";

const STYLES: Record<ReminderStatus, string> = {
  Scheduled: "bg-[#e7e2dc] text-charcoal",
  Delivered: "bg-[#d9e6f2] text-[#2c4a66]",
  Played: "bg-[#f6e7a8] text-[#6b5512]",
  Heeded: "bg-sage/40 text-[#3d5232]",
  Missed: "bg-[#f6d2cf] text-[#8a2f27]",
  Interrupted: "bg-peach text-orange-dark",
  Ignored: "bg-[#ecebea] text-muted",
};

export default function StatusChip({ status }: { status: ReminderStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLES[status]}`}>{status}</span>;
}
