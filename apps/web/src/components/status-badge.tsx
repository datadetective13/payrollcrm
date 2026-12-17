export function StatusBadge({ status, label }: { status: string; label: string }) {
  const color = { DRAFT: "bg-slate-100 text-slate-700", APPROVED: "bg-amber-100 text-amber-800", PAID: "bg-emerald-100 text-emerald-800", FUNDING_FAILED: "bg-red-100 text-red-800" }[status] ?? "bg-slate-100";
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${color}`}>{label}</span>;
}
