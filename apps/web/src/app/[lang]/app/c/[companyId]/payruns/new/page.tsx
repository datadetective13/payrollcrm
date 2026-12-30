import Link from "next/link";
import { Suspense } from "react";
import { frequenciesInUse, nextPayday, PAY_FREQUENCIES, payRunCandidates, suggestPeriod, vacationBalances } from "@payroll/service";
import type { PayFrequency } from "@payroll/db";
import { ActionForm } from "@/components/action-form";
import { ArrowRightIcon } from "@/components/icons";
import { Initials } from "@/components/initials";
import { Stepper } from "@/components/stepper";
import { companyContext, ROLES } from "@/lib/company";
import { date, isoDate, money } from "@/lib/format";
import { fmt, getDictionary } from "../../../../../dictionaries";
import { calculatePayRun } from "../../actions";
import { Loading } from "../../loading-text";
import { rateSuffix } from "../../employees/worker-status";

type Props = PageProps<"/[lang]/app/c/[companyId]/payruns/new">;

export default function NewPayRunPage({ params, searchParams }: Props) {
  return <Suspense fallback={<Loading />}><NewPayRun params={params} searchParams={searchParams} /></Suspense>;
}

async function NewPayRun({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, companyId } = await params;
  const sp = await searchParams;
  const dict = await getDictionary();
  const t = dict.company.payRuns;
  const e = dict.company.employees;
  const { ctx } = await companyContext(lang, companyId, ROLES.manage);
  const schedules = await frequenciesInUse(ctx);
  if (schedules.length === 0) {
    return <p className="card text-sm">{t.noEmployees} <Link className="text-emerald-700 underline" href={`/${lang}/app/c/${companyId}/employees/new`}>{e.add}</Link></p>;
  }
  const requested = PAY_FREQUENCIES.find((f) => f === sp["schedule"]);
  const frequency: PayFrequency = requested ?? schedules[0]!.frequency;
  const payDate = await nextPayday(ctx, frequency);
  const period = suggestPeriod(payDate, frequency);
  const people = await payRunCandidates(ctx, frequency, period.start, period.end);
  const banked = await vacationBalances(ctx, people.filter((x) => x.vacationMode === "ACCRUED").map((x) => x.id));
  const anyBanked = people.some((x) => x.vacationMode === "ACCRUED");
  const base = `/${lang}/app/c/${companyId}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">{t.newTitle}</h1>
        <Stepper steps={t.steps} current={0} />
      </div>
      {(schedules.length > 1 || requested) && (
        <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label={t.schedule}>
          <span className="text-slate-500">{t.schedule}:</span>
          {(schedules.some((s) => s.frequency === frequency) ? schedules : [{ frequency, count: 0 }, ...schedules]).map((s) => (
            <Link key={s.frequency} href={`${base}/payruns/new?schedule=${s.frequency}`} aria-current={s.frequency === frequency ? "page" : undefined}
              className={`rounded-lg px-3 py-1.5 font-medium ${s.frequency === frequency ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100"}`}>
              {dict.company.settings.freq[s.frequency]} <span className="text-slate-400">({s.count})</span>
            </Link>
          ))}
          <span className="text-xs text-slate-400">· {t.scheduleHelp}</span>
        </nav>
      )}
      <ActionForm action={calculatePayRun} submitLabel={t.calculate} pendingLabel={t.calculating} icon={<ArrowRightIcon className="h-4 w-4" />} className="space-y-6">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="companyId" value={companyId} />
        <input type="hidden" name="frequency" value={frequency} />
        <section className="card space-y-4">
          <p className="text-sm text-slate-600">{t.newHelp} <span className="text-slate-400">· {dict.company.settings.freq[frequency]}</span></p>
          <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="payDate">{t.payDate}</label><input id="payDate" name="payDate" type="date" required defaultValue={isoDate(payDate)} className="field" /></div>
            <div><label className="label" htmlFor="periodStart">{t.periodStart}</label><input id="periodStart" name="periodStart" type="date" required defaultValue={isoDate(period.start)} className="field" /></div>
            <div><label className="label" htmlFor="periodEnd">{t.periodEnd}</label><input id="periodEnd" name="periodEnd" type="date" required defaultValue={isoDate(period.end)} className="field" /></div>
          </div>
        </section>
        {people.length === 0 ? <p className="card text-sm text-slate-500">{t.nobodyOnSchedule}</p> : (
          <section className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b bg-slate-50"><tr>
                <th className="th w-12">{t.include}</th><th className="th">{t.employee}</th><th className="th">{e.pay}</th>
                <th className="th">{t.paidByCol}</th><th className="th">{t.hours}</th><th className="th">{t.bonus}</th>
                {anyBanked && <th className="th">{t.vacationPayout}</th>}
              </tr></thead>
              <tbody className="divide-y">
                {people.map((x) => (
                  <tr key={x.id}>
                    <td className="td"><input type="hidden" name="employeeId" value={x.id} /><input type="checkbox" name={`include.${x.id}`} defaultChecked aria-label={`${x.firstName} ${x.lastName}`} className="h-4 w-4 accent-emerald-700" /></td>
                    <td className="td">
                      <span className="flex items-center gap-3">
                        <Initials first={x.firstName} last={x.lastName} />
                        <span>
                          <span className="block font-medium">{x.firstName} {x.lastName}</span>
                          <span className="flex flex-wrap gap-1.5 text-xs">
                            {x.workerType === "CONTRACTOR" && <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-800">{e.contractor}</span>}
                            {x.endDate && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">{fmt(t.finalPay, { date: date(lang, x.endDate) })}</span>}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="td text-slate-600">{money(lang, x.payRate)} {rateSuffix(e, x.payType)}</td>
                    <td className="td text-slate-600">{e.method[x.paymentMethod]}</td>
                    <td className="td">{x.payType === "HOURLY" ? <input name={`hours.${x.id}`} defaultValue={x.defaultHours?.toString() ?? ""} inputMode="decimal" className="field w-24" aria-label={t.hours} /> : <span className="text-slate-400">—</span>}</td>
                    <td className="td"><div className="relative w-32"><span className="pointer-events-none absolute left-3 top-2 text-sm text-slate-400">$</span><input name={`bonus.${x.id}`} inputMode="decimal" placeholder="0.00" className="field pl-6" aria-label={t.bonus} /></div></td>
                    {anyBanked && (
                      <td className="td">
                        {x.vacationMode === "ACCRUED" ? (
                          <div className="w-32">
                            <div className="relative"><span className="pointer-events-none absolute left-3 top-2 text-sm text-slate-400">$</span><input name={`vacationPayout.${x.id}`} inputMode="decimal" placeholder="0.00" className="field pl-6" aria-label={t.vacationPayout} /></div>
                            <p className="mt-1 text-xs text-slate-500">{fmt(t.banked, { amount: money(lang, banked.get(x.id) ?? "0") })}</p>
                          </div>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </ActionForm>
    </div>
  );
}
