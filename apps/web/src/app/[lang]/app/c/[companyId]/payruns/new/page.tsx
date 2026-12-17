import Link from "next/link";
import { Suspense } from "react";
import { listEmployees, nextPayday, suggestPeriod } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
import { ArrowRightIcon } from "@/components/icons";
import { Initials } from "@/components/initials";
import { Stepper } from "@/components/stepper";
import { companyContext, ROLES } from "@/lib/company";
import { isoDate, money } from "@/lib/format";
import { getDictionary } from "../../../../../dictionaries";
import { calculatePayRun } from "../../actions";
import { Loading } from "../../loading-text";

export default function NewPayRunPage({ params }: PageProps<"/[lang]/app/c/[companyId]/payruns/new">) {
  return <Suspense fallback={<Loading />}><NewPayRun params={params} /></Suspense>;
}

async function NewPayRun({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/payruns/new">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.payRuns;
  const e = dict.company.employees;
  const { ctx, company } = await companyContext(lang, companyId, ROLES.manage);
  const employees = await listEmployees(ctx);
  if (employees.length === 0) {
    return <p className="card text-sm">{t.noEmployees} <Link className="text-emerald-700 underline" href={`/${lang}/app/c/${companyId}/employees/new`}>{e.add}</Link></p>;
  }
  const payDate = await nextPayday(ctx, company.payFrequency);
  const period = suggestPeriod(payDate, company.payFrequency);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">{t.newTitle}</h1>
        <Stepper steps={t.steps} current={0} />
      </div>
      <ActionForm action={calculatePayRun} submitLabel={t.calculate} pendingLabel={t.calculating} icon={<ArrowRightIcon className="h-4 w-4" />} className="space-y-6">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="companyId" value={companyId} />
        <section className="card space-y-4">
          <p className="text-sm text-slate-600">{t.newHelp} <span className="text-slate-400">· {dict.company.settings.freq[company.payFrequency]}</span></p>
          <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="payDate">{t.payDate}</label><input id="payDate" name="payDate" type="date" required defaultValue={isoDate(payDate)} className="field" /></div>
            <div><label className="label" htmlFor="periodStart">{t.periodStart}</label><input id="periodStart" name="periodStart" type="date" required defaultValue={isoDate(period.start)} className="field" /></div>
            <div><label className="label" htmlFor="periodEnd">{t.periodEnd}</label><input id="periodEnd" name="periodEnd" type="date" required defaultValue={isoDate(period.end)} className="field" /></div>
          </div>
        </section>
        <section className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50"><tr>
              <th className="th w-12">{t.include}</th><th className="th">{t.employee}</th><th className="th">{e.pay}</th><th className="th">{t.hours}</th><th className="th">{t.bonus}</th>
            </tr></thead>
            <tbody className="divide-y">
              {employees.map((x) => (
                <tr key={x.id}>
                  <td className="td"><input type="hidden" name="employeeId" value={x.id} /><input type="checkbox" name={`include.${x.id}`} defaultChecked aria-label={`${x.firstName} ${x.lastName}`} className="h-4 w-4 accent-emerald-700" /></td>
                  <td className="td"><span className="flex items-center gap-3"><Initials first={x.firstName} last={x.lastName} /><span className="font-medium">{x.firstName} {x.lastName}</span></span></td>
                  <td className="td text-slate-600">{money(lang, x.payRate)} {x.payType === "SALARY" ? e.perYear : e.perHour}</td>
                  <td className="td">{x.payType === "HOURLY" ? <input name={`hours.${x.id}`} defaultValue={x.defaultHours?.toString() ?? ""} inputMode="decimal" className="field w-24" aria-label={t.hours} /> : <span className="text-slate-400">—</span>}</td>
                  <td className="td"><div className="relative w-32"><span className="pointer-events-none absolute left-3 top-2 text-sm text-slate-400">$</span><input name={`bonus.${x.id}`} inputMode="decimal" placeholder="0.00" className="field pl-6" aria-label={t.bonus} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </ActionForm>
    </div>
  );
}

