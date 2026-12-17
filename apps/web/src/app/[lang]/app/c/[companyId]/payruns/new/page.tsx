import { Suspense } from "react";
import { listEmployees, suggestPeriod } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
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
  const { ctx, company } = await companyContext(lang, companyId, ROLES.manage);
  const employees = await listEmployees(ctx);
  if (employees.length === 0) return <p className="card text-sm">{t.noEmployees}</p>;

  // Default: the next Friday at least a week out.
  const d = new Date();
  const payDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 7));
  while (payDate.getUTCDay() !== 5) payDate.setUTCDate(payDate.getUTCDate() + 1);
  const period = suggestPeriod(payDate, company.payFrequency);

  return (
    <ActionForm action={calculatePayRun} submitLabel={t.calculate} pendingLabel={t.calculating} className="card space-y-5">
      <h2 className="text-xl font-semibold">{t.newTitle}</h2>
      <p className="text-sm text-slate-600">{dict.company.settings.payFrequency}: {dict.company.settings.freq[company.payFrequency]}</p>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid max-w-2xl grid-cols-3 gap-3">
        <div><label className="label" htmlFor="payDate">{t.payDate}</label><input id="payDate" name="payDate" type="date" required defaultValue={isoDate(payDate)} className="field" /></div>
        <div><label className="label" htmlFor="periodStart">{t.periodStart}</label><input id="periodStart" name="periodStart" type="date" required defaultValue={isoDate(period.start)} className="field" /></div>
        <div><label className="label" htmlFor="periodEnd">{t.periodEnd}</label><input id="periodEnd" name="periodEnd" type="date" required defaultValue={isoDate(period.end)} className="field" /></div>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-slate-500"><tr><th className="py-2">{t.include}</th><th>{t.employee}</th><th>{dict.company.employees.pay}</th><th>{t.hours}</th><th>{t.bonus}</th></tr></thead>
        <tbody className="divide-y">
          {employees.map((e) => (
            <tr key={e.id}>
              <td className="py-2"><input type="hidden" name="employeeId" value={e.id} /><input type="checkbox" name={`include.${e.id}`} defaultChecked aria-label={`${e.firstName} ${e.lastName}`} /></td>
              <td className="font-medium">{e.firstName} {e.lastName}</td>
              <td>{money(lang, e.payRate)} {e.payType === "SALARY" ? dict.company.employees.perYear : dict.company.employees.perHour}</td>
              <td>{e.payType === "HOURLY" ? <input name={`hours.${e.id}`} defaultValue={e.defaultHours?.toString() ?? ""} inputMode="decimal" className="field w-24" aria-label={t.hours} /> : <span className="text-slate-400">—</span>}</td>
              <td><input name={`bonus.${e.id}`} inputMode="decimal" placeholder="0.00" className="field w-28" aria-label={t.bonus} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </ActionForm>
  );
}
