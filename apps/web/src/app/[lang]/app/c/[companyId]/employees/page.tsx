import Link from "next/link";
import { Suspense } from "react";
import { listEmployees } from "@payroll/service";
import { PlusIcon } from "@/components/icons";
import { Initials } from "@/components/initials";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { fmt, getDictionary } from "../../../../dictionaries";
import { Loading } from "../loading-text";

export default function EmployeesPage({ params }: PageProps<"/[lang]/app/c/[companyId]/employees">) {
  return <Suspense fallback={<Loading />}><Employees params={params} /></Suspense>;
}

async function Employees({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/employees">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.employees;
  const { ctx, membership } = await companyContext(lang, companyId);
  const employees = await listEmployees(ctx);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">{t.title}</h1>
          <p className="muted mt-1">{fmt(t.count, { n: String(employees.length) })}</p>
        </div>
        {can(membership.role, "manage") && <Link href={`/${lang}/app/c/${companyId}/employees/new`} className="btn-primary gap-2"><PlusIcon className="h-4 w-4" />{t.add}</Link>}
      </div>
      {employees.length === 0 ? <p className="card text-sm text-slate-500">{dict.company.common.none}</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50">
              <tr><th className="th">{t.name}</th><th className="th">{t.payType}</th><th className="th text-right">{t.pay}</th><th className="th">{t.started}</th><th className="th">{t.sin}</th><th className="th">{t.bank}</th></tr>
            </thead>
            <tbody className="divide-y">
              {employees.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="td">
                    <span className="flex items-center gap-3">
                      <Initials first={e.firstName} last={e.lastName} />
                      <span><span className="block font-medium">{e.firstName} {e.lastName}</span>{e.email && <span className="block text-xs text-slate-500">{e.email}</span>}</span>
                    </span>
                  </td>
                  <td className="td"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.payType === "SALARY" ? "bg-sky-50 text-sky-800" : "bg-violet-50 text-violet-800"}`}>{e.payType === "SALARY" ? t.salaried : t.hourly}</span></td>
                  <td className="td text-right">{money(lang, e.payRate)} <span className="text-slate-500">{e.payType === "SALARY" ? t.perYear : t.perHour}</span></td>
                  <td className="td text-slate-600">{date(lang, e.startDate)}</td>
                  <td className="td font-mono text-slate-600">•••-••{e.sinLast4.slice(0, 1)}-{e.sinLast4.slice(1)}</td>
                  <td className="td font-mono text-slate-600">••••{e.bankAccountLast4}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
