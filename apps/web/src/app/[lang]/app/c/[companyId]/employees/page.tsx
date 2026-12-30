import Link from "next/link";
import { Suspense } from "react";
import { listEmployees, type EmployeeFilter } from "@payroll/service";
import { PlusIcon } from "@/components/icons";
import { Initials } from "@/components/initials";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { fmt, getDictionary } from "../../../../dictionaries";
import { Loading } from "../loading-text";
import { rateSuffix, WorkerStatus, WorkerTypeBadge } from "./worker-status";

type Props = PageProps<"/[lang]/app/c/[companyId]/employees">;
const FILTERS: EmployeeFilter[] = ["active", "inactive", "all"];

export default function EmployeesPage({ params, searchParams }: Props) {
  return <Suspense fallback={<Loading />}><Employees params={params} searchParams={searchParams} /></Suspense>;
}

async function Employees({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, companyId } = await params;
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f === sp["show"]) ?? "active";
  const dict = await getDictionary();
  const t = dict.company.employees;
  const { ctx, membership } = await companyContext(lang, companyId);
  const [employees, active] = await Promise.all([listEmployees(ctx, filter), filter === "active" ? null : listEmployees(ctx, "active")]);
  const base = `/${lang}/app/c/${companyId}/employees`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="page-title">{t.title}</h1>
          <p className="muted mt-1">{fmt(t.count, { n: String((active ?? employees).length) })}</p>
        </div>
        {can(membership.role, "manage") && <Link href={`${base}/new`} className="btn-primary gap-2"><PlusIcon className="h-4 w-4" />{t.add}</Link>}
      </div>
      <nav className="flex gap-1" aria-label={t.status}>
        {FILTERS.map((f) => (
          <Link key={f} href={f === "active" ? base : `${base}?show=${f}`} aria-current={f === filter ? "page" : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${f === filter ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100"}`}>
            {t.filter[f]}
          </Link>
        ))}
      </nav>
      {employees.length === 0 ? <p className="card text-sm text-slate-500">{t.none}</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50">
              <tr>
                <th className="th">{t.name}</th><th className="th">{t.type}</th><th className="th text-right">{t.pay}</th>
                <th className="th">{t.frequency}</th><th className="th">{t.paidBy}</th><th className="th">{t.started}</th><th className="th">{t.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {employees.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="td">
                    <Link href={`${base}/${e.id}`} className="flex items-center gap-3">
                      <Initials first={e.firstName} last={e.lastName} />
                      <span><span className="block font-medium text-emerald-900 hover:underline">{e.firstName} {e.lastName}</span>{e.email && <span className="block text-xs text-slate-500">{e.email}</span>}</span>
                    </Link>
                  </td>
                  <td className="td"><WorkerTypeBadge t={t} workerType={e.workerType} /></td>
                  <td className="td whitespace-nowrap text-right">{money(lang, e.payRate)} <span className="text-slate-500">{rateSuffix(t, e.payType)}</span></td>
                  <td className="td text-slate-600">{dict.company.settings.freq[e.payFrequency]}</td>
                  <td className="td text-slate-600">{t.method[e.paymentMethod]}{e.paymentMethod === "DIRECT_DEPOSIT" && e.bankAccountLast4 ? <span className="font-mono"> ••••{e.bankAccountLast4}</span> : null}</td>
                  <td className="td text-slate-600">{date(lang, e.startDate)}</td>
                  <td className="td"><WorkerStatus lang={lang} t={t} active={e.active} endDate={e.endDate} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
