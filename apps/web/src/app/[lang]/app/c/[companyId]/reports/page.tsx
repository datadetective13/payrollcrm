import { Suspense } from "react";
import { contractorPayments, payrollRegister, remittanceSummary } from "@payroll/service";
import { companyContext } from "@/lib/company";
import { date, money, monthShort } from "@/lib/format";
import { getDictionary } from "../../../../dictionaries";
import { Loading } from "../loading-text";

type Props = PageProps<"/[lang]/app/c/[companyId]/reports">;

export default function ReportsPage({ params, searchParams }: Props) {
  return <Suspense fallback={<Loading />}><Reports params={params} searchParams={searchParams} /></Suspense>;
}

async function Reports({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, companyId } = await params;
  const sp = await searchParams;
  const year = Number(sp["year"]) || new Date().getUTCFullYear();
  const dict = await getDictionary();
  const t = dict.company.reports;
  const p = dict.company.payRuns;
  const { ctx, company } = await companyContext(lang, companyId);
  const [register, remittances, contractors] = await Promise.all([payrollRegister(ctx, year), remittanceSummary(ctx, year), contractorPayments(ctx, year)]);
  const sum = (k: "gross" | "cpp" | "cpp2" | "ei" | "tax" | "net") => register.reduce((a, r) => a.plus(r[k]), register[0]?.[k].minus(register[0][k]) ?? null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4"><h1 className="page-title">{t.title}</h1><form className="flex items-end gap-2">
        <div><label className="label" htmlFor="year">{t.year}</label>
          <select id="year" name="year" defaultValue={year} className="field">{[2026, 2027].map((y) => <option key={y}>{y}</option>)}</select></div>
        <button className="btn-secondary">{dict.company.common.view}</button>
      </form></div>

      <section className="card space-y-3 overflow-x-auto">
        <h2 className="text-lg font-semibold">{t.register} {year}</h2>
        <p className="text-sm text-slate-600">{t.registerHelp}</p>
        {register.length === 0 ? <p className="text-sm text-slate-500">{dict.company.common.none}</p> : (
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr><th className="py-2">{p.employee}</th><th className="text-right">{t.pays}</th><th className="text-right">{p.gross}</th><th className="text-right">{p.cpp}</th><th className="text-right">{p.cpp2}</th><th className="text-right">{p.ei}</th><th className="text-right">{p.tax}</th><th className="text-right">{p.net}</th></tr></thead>
            <tbody className="divide-y">
              {register.map((r) => (
                <tr key={r.employeeName}><td className="py-2 font-medium">{r.employeeName}</td><td className="text-right">{r.pays}</td><td className="text-right">{money(lang, r.gross)}</td><td className="text-right">{money(lang, r.cpp)}</td><td className="text-right">{money(lang, r.cpp2)}</td><td className="text-right">{money(lang, r.ei)}</td><td className="text-right">{money(lang, r.tax)}</td><td className="text-right">{money(lang, r.net)}</td></tr>
              ))}
              <tr className="font-semibold"><td className="py-2">{dict.company.common.total}</td><td /><td className="text-right">{money(lang, sum("gross"))}</td><td className="text-right">{money(lang, sum("cpp"))}</td><td className="text-right">{money(lang, sum("cpp2"))}</td><td className="text-right">{money(lang, sum("ei"))}</td><td className="text-right">{money(lang, sum("tax"))}</td><td className="text-right">{money(lang, sum("net"))}</td></tr>
            </tbody>
          </table>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">{t.remittances} {year}</h2>
        <p className="text-sm text-slate-600">{t.remittancesHelp}</p>
        {company.craPayrollAccount && <p className="text-sm text-slate-600">{t.craAccount}: <span className="font-mono">{company.craPayrollAccount}</span></p>}
        {remittances.length === 0 ? <p className="text-sm text-slate-500">{dict.company.common.none}</p> : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr>
              <th className="py-2">{t.month}</th><th className="text-right">{t.grossPayroll}</th><th className="text-right">{t.employeesLast}</th>
              <th className="text-right">{t.amount}</th><th className="pl-4">{t.due}</th><th className="pl-4">{t.status}</th>
            </tr></thead>
            <tbody className="divide-y">
              {remittances.map((r) => (
                <tr key={r.periodMonth}>
                  <td className="py-2">{r.periodMonth} <span className="text-slate-400">· {monthShort(lang, r.periodMonth, true)}</span></td>
                  <td className="text-right">{money(lang, r.grossPayroll.toFixed2())}</td>
                  <td className="text-right">{r.employeesLastPeriod}</td>
                  <td className="text-right font-medium">{money(lang, r.amount.toFixed2())}</td>
                  <td className="pl-4">{date(lang, r.dueDate)}</td>
                  <td className="pl-4">{t.rstatus[r.status as "SCHEDULED" | "PAID"]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </section>

      {contractors.length > 0 && (
        <section className="card space-y-3 overflow-x-auto">
          <h2 className="text-lg font-semibold">{t.contractors} {year}</h2>
          <p className="text-sm text-slate-600">{t.contractorsHelp}</p>
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr><th className="py-2">{dict.company.employees.name}</th><th>{t.bn}</th><th className="text-right">{t.payments}</th><th className="text-right">{t.totalPaid}</th></tr></thead>
            <tbody className="divide-y">
              {contractors.map((c) => (
                <tr key={c.name}><td className="py-2 font-medium">{c.name}</td><td className="font-mono text-slate-600">{c.businessNumber ?? "—"}</td><td className="text-right">{c.payments}</td><td className="text-right font-medium">{money(lang, c.total.toFixed2())}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
