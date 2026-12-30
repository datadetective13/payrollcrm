import type { Dictionary } from "../../../../dictionaries";
import { date } from "@/lib/format";

/** Active / Leaving {date} / Left {date} / Inactive. */
export function WorkerStatus({ lang, t, active, endDate }: { lang: string; t: Dictionary["company"]["employees"]; active: boolean; endDate: Date | null }) {
  const label = active
    ? endDate ? t.leaving.replace("{date}", date(lang, endDate)) : t.active
    : endDate ? t.left.replace("{date}", date(lang, endDate)) : t.inactive;
  const tone = active ? (endDate ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800") : "bg-slate-100 text-slate-600";
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}

export function WorkerTypeBadge({ t, workerType }: { t: Dictionary["company"]["employees"]; workerType: "EMPLOYEE" | "CONTRACTOR" }) {
  return workerType === "CONTRACTOR"
    ? <span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800">{t.contractor}</span>
    : <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">{t.employee}</span>;
}

/** "$78,000.00 / year", "$24.50 / hour", "$850.00 / pay" */
export function rateSuffix(t: Dictionary["company"]["employees"], payType: string) {
  return payType === "SALARY" ? t.perYear : payType === "HOURLY" ? t.perHour : t.perPay;
}
