import Link from "next/link";
import { Suspense } from "react";
import { listEmployees } from "@payroll/service";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { getDictionary } from "../../../../dictionaries";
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
    <section className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">{t.title}</h2>
        {can(membership.role, "manage") && <Link href={`/${lang}/app/c/${companyId}/employees/new`} className="btn-primary">{t.add}</Link>}
      </div>
      {employees.length === 0 ? <p className="text-sm text-slate-500">{dict.company.common.none}</p> : (
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr><th className="py-2">{t.name}</th><th>{t.pay}</th><th>{t.started}</th><th>{t.sin}</th><th>{t.bank}</th></tr>
          </thead>
          <tbody className="divide-y">
            {employees.map((e) => (
              <tr key={e.id}>
                <td className="py-2 font-medium">{e.firstName} {e.lastName}</td>
                <td>{money(lang, e.payRate)} {e.payType === "SALARY" ? t.perYear : t.perHour}</td>
                <td>{date(lang, e.startDate)}</td>
                <td className="font-mono">•••-••{e.sinLast4.slice(0, 1)}-{e.sinLast4.slice(1)}</td>
                <td className="font-mono">••••{e.bankAccountLast4}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
