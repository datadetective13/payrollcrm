import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPayRun, isReadyForPayroll, remittanceDueDate } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
import { AlertIcon, CheckCircleIcon, CheckIcon, ClockIcon, DownloadIcon, FastForwardIcon, PrintIcon, XCircleIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { Stepper } from "@/components/stepper";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { fmt, getDictionary } from "../../../../../dictionaries";
import { approveRun, deleteDraft, simulateBank } from "../../actions";
import { Loading } from "../../loading-text";

type Props = PageProps<"/[lang]/app/c/[companyId]/payruns/[runId]">;

export default function PayRunPage({ params }: Props) {
  return <Suspense fallback={<Loading />}><PayRun params={params} /></Suspense>;
}

async function PayRun({ params }: { params: Props["params"] }) {
  const { lang, companyId, runId } = await params;
  const dict = await getDictionary();
  const t = dict.company.payRuns;
  const { ctx, company, membership } = await companyContext(lang, companyId);
  const run = await getPayRun(ctx, runId);
  if (!run) notFound();
  const base = `/${lang}/app/c/${companyId}`;
  const hidden = (<><input type="hidden" name="lang" value={lang} /><input type="hidden" name="companyId" value={companyId} /><input type="hidden" name="runId" value={run.id} /></>);
  const sum = (k: "cpp" | "cpp2" | "ei" | "federalTax" | "provincialTax" | "gross" | "net") => run.stubs.reduce((a, s) => a + Number(s[k]), 0);

  const stepIndex = { DRAFT: 1, APPROVED: 3, FUNDING_FAILED: 3, PAID: 4 }[run.status];
  const debit = run.movements.find((m) => m.kind === "EMPLOYER_DEBIT");
  const payouts = run.movements.filter((m) => m.kind === "EMPLOYEE_PAYOUT");
  const returned = payouts.filter((m) => m.status === "RETURNED");
  const craDue = run.remittances[0]?.dueDate ?? remittanceDueDate(run.payDate);
  const manual = run.stubs.filter((s) => s.paymentMethod !== "DIRECT_DEPOSIT");
  const deposited = run.stubs.length - manual.length;
  const manualNet = manual.reduce((a, s) => a + Number(s.net), 0);
  const hasDebit = Number(run.totalFunding) > 0;
  const owesCra = Number(run.totalRemittance) > 0;

  type Step = { state: "done" | "wait" | "fail"; title: string; detail?: string };
  const paid = run.status === "PAID";
  const timeline: Step[] = run.status === "DRAFT" ? [] : [
    { state: "done", title: t.tlApproved, ...(run.approvedAt ? { detail: date(lang, run.approvedAt) } : {}) },
    ...(!hasDebit ? [] : [
      debit?.status === "RETURNED" || run.status === "FUNDING_FAILED"
        ? { state: "fail", title: t.tlBounced, detail: t.failedHelp } as Step
        : { state: debit?.status === "SETTLED" ? "done" : "wait", title: t.tlFunds, detail: money(lang, run.totalFunding) } as Step,
    ]),
    ...(run.status === "FUNDING_FAILED" ? [] : [
      {
        state: paid ? "done" : "wait",
        title: manual.length ? fmt(t.tlPaidMixed, { dd: String(deposited), manual: String(manual.length) }) : t.tlPaid,
        detail: payouts.length ? `${payouts.length - returned.length}/${payouts.length} · ${date(lang, run.payDate)}` : date(lang, run.payDate),
      } as Step,
      owesCra
        ? { state: run.remittances.length ? "done" : "wait", title: fmt(t.tlCra, { date: date(lang, craDue) }), detail: money(lang, run.totalRemittance) } as Step
        : { state: "done", title: t.noCra } as Step,
    ]),
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link href={`${base}/payruns`} className="text-sm text-slate-500 hover:text-slate-800">← {t.back}</Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="page-title">{t.payDate}: {date(lang, run.payDate)}</h1>
              <StatusBadge status={run.status} label={t.status[run.status]} />
            </div>
            <p className="mt-1 text-sm text-slate-500">{t.period}: {date(lang, run.periodStart)} – {date(lang, run.periodEnd)} · {fmt(t.employeesN, { n: String(run.stubs.length) })}</p>
          </div>
          <Stepper steps={t.steps} current={stepIndex} failed={run.status === "FUNDING_FAILED"} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-4 lg:col-span-2">
          <h2 className="font-medium">{t.whereMoney}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-emerald-50 p-4"><p className="text-sm text-emerald-900">{t.toEmployees}</p><p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-900">{money(lang, Number(run.totalNet) - manualNet)}</p></div>
            <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-slate-600">{t.toCra}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{money(lang, run.totalRemittance)}</p></div>
            <div className="rounded-lg border-2 border-slate-200 p-4"><p className="text-sm text-slate-600">{t.totalWithdrawn}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{money(lang, run.totalFunding)}</p></div>
          </div>
          {manual.length > 0 && (
            <div className="rounded-lg border border-dashed border-slate-300 p-4">
              <p className="text-sm text-slate-600">{t.byYou}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{money(lang, manualNet)}</p>
              <p className="text-xs text-slate-500">{t.byYouHelp}</p>
            </div>
          )}
          <p className="text-xs text-slate-500">{t.gross} {money(lang, run.totalGross)} · {dict.company.stub.employerContrib} {money(lang, Number(run.totalEmployerCost) - Number(run.totalGross))}</p>
        </section>

        <section className="card space-y-4">
          {run.status === "DRAFT" && (
            <>
              <h2 className="font-medium">{t.steps[2]}</h2>
              <p className="text-sm text-slate-600">{t.reviewHelp}</p>
              {!isReadyForPayroll(company) && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{t.needSetup} <Link href={`${base}/settings`} className="underline">{dict.company.nav.settings}</Link></p>}
              {can(membership.role, "approve") && isReadyForPayroll(company) && (
                <ActionForm
                  action={approveRun} submitLabel={t.approve} pendingLabel={t.approving} submitClassName="btn-primary w-full py-3"
                  icon={<CheckIcon className="h-4 w-4" />}
                  confirm={{
                    title: t.approveTitle, confirmLabel: t.approve, cancelLabel: t.cancel,
                    body: (
                      <ul className="space-y-2">
                        {hasDebit && <li>• {fmt(t.approveDebit, { amount: money(lang, run.totalFunding), last4: company.bankAccountLast4 ?? "" })}</li>}
                        <li>• {manual.length
                          ? fmt(t.approvePayMixed, { n: String(run.stubs.length), date: date(lang, run.payDate), dd: String(deposited), manual: String(manual.length) })
                          : fmt(t.approvePay, { n: String(run.stubs.length), date: date(lang, run.payDate) })}</li>
                        {owesCra && <li>• {fmt(t.approveCra, { amount: money(lang, run.totalRemittance), date: date(lang, craDue) })}</li>}
                      </ul>
                    ),
                  }}
                >{hidden}</ActionForm>
              )}
              {can(membership.role, "manage") && (
                <ActionForm action={deleteDraft} submitLabel={t.delete} pendingLabel={t.deleting} submitClassName="btn-danger w-full">{hidden}</ActionForm>
              )}
            </>
          )}
          {run.status !== "DRAFT" && (
            <>
              <h2 className="font-medium">{t.timeline}</h2>
              <ol className="space-y-4">
                {timeline.map((s, i) => {
                  const Icon = s.state === "done" ? CheckCircleIcon : s.state === "fail" ? XCircleIcon : ClockIcon;
                  const color = s.state === "done" ? "text-emerald-600" : s.state === "fail" ? "text-red-600" : "text-slate-300";
                  return (
                    <li key={i} className="flex gap-3">
                      <Icon className={`h-6 w-6 shrink-0 ${color}`} />
                      <div className="text-sm">
                        <p className={s.state === "wait" ? "text-slate-400" : "font-medium"}>{s.title}</p>
                        {s.detail && <p className={s.state === "fail" ? "text-red-700" : "text-slate-500"}>{s.state === "wait" ? `${t.tlWaiting} · ${s.detail}` : s.detail}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
          {run.status === "APPROVED" && can(membership.role, "approve") && (
            <div className="rounded-lg border-2 border-dashed border-amber-300 bg-amber-50/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">{t.demoControls}</p>
              <p className="mt-1 text-sm text-amber-900">{t.fastForwardHelp}</p>
              <ActionForm action={simulateBank} submitLabel={t.fastForward} pendingLabel={t.fastForwarding} submitClassName="btn-primary w-full" icon={<FastForwardIcon className="h-4 w-4" />}>{hidden}</ActionForm>
            </div>
          )}
        </section>
      </div>

      {returned.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertIcon className="h-5 w-5 shrink-0" />{t.returnedHelp}</p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Link href={`${base}/payruns/${run.id}/payslips`} className="btn-secondary gap-2"><PrintIcon className="h-4 w-4" />{dict.company.payslip.printView}</Link>
        <a href={`${base}/payruns/${run.id}/payslips/pdf`} className="btn-primary gap-2" download><DownloadIcon className="h-4 w-4" />{dict.company.payslip.downloadAll}</a>
      </div>
      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-slate-50">
            <tr><th className="th">{t.employee}</th><th className="th">{t.paidByCol}</th><th className="th text-right">{t.gross}</th><th className="th text-right">{t.cpp}</th><th className="th text-right">{t.ei}</th><th className="th text-right">{t.fedTax}</th><th className="th text-right">{t.onTax}</th><th className="th text-right">{t.net}</th><th className="th" /></tr>
          </thead>
          <tbody className="divide-y">
            {run.stubs.map((s) => {
              const back = returned.some((m) => m.payStubId === s.id);
              return (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="td font-medium">
                    {s.employeeName}
                    {Number(s.vacationPay) > 0 && <span className="ml-2 rounded bg-sky-50 px-1.5 py-0.5 text-xs font-normal text-sky-800">+{dict.company.employees.vacationTitle} {money(lang, s.vacationPay)}</span>}
                    {Number(s.bonus) > 0 && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-normal text-emerald-800">+{t.bonus} {money(lang, s.bonus)}</span>}
                    {back && <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-normal text-red-700">{t.mstatus.RETURNED}</span>}
                    {s.workerType === "CONTRACTOR" && <span className="ml-2 rounded bg-orange-50 px-1.5 py-0.5 text-xs font-normal text-orange-800">{dict.company.employees.contractor}</span>}
                  </td>
                  <td className="td text-slate-600">{dict.company.employees.method[s.paymentMethod]}</td>
                  <td className="td text-right">{money(lang, s.gross)}</td>
                  {s.workerType === "CONTRACTOR" ? (
                    <td className="td text-center text-xs text-slate-400" colSpan={4}>{dict.company.stub.noDeductions}</td>
                  ) : (
                    <>
                      <td className="td text-right">{money(lang, Number(s.cpp) + Number(s.cpp2))}</td>
                      <td className="td text-right">{money(lang, s.ei)}</td>
                      <td className="td text-right">{money(lang, s.federalTax)}</td>
                      <td className="td text-right">{money(lang, s.provincialTax)}</td>
                    </>
                  )}
                  <td className="td text-right font-semibold">{money(lang, s.net)}</td>
                  <td className="td text-right"><Link className="text-emerald-700 hover:underline" href={`${base}/payruns/${run.id}/stubs/${s.id}`}>{t.stub}</Link></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 bg-slate-50 font-semibold">
            <tr>
              <td className="td">{dict.company.common.total}</td>
              <td />
              <td className="td text-right">{money(lang, sum("gross"))}</td>
              <td className="td text-right">{money(lang, sum("cpp") + sum("cpp2"))}</td>
              <td className="td text-right">{money(lang, sum("ei"))}</td>
              <td className="td text-right">{money(lang, sum("federalTax"))}</td>
              <td className="td text-right">{money(lang, sum("provincialTax"))}</td>
              <td className="td text-right">{money(lang, sum("net"))}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </section>

      {run.movements.length > 0 && (
        <details className="card">
          <summary className="cursor-pointer font-medium">{t.details}</summary>
          <ul className="mt-3 divide-y text-sm">
            {run.movements.map((m) => {
              const stub = m.payStubId ? run.stubs.find((s) => s.id === m.payStubId) : null;
              return (
                <li key={m.id} className="flex justify-between gap-3 py-2">
                  <span>{t.kind[m.kind]}{stub ? `: ${stub.employeeName} (••••${stub.bankLast4})` : ""}</span>
                  <span className={m.status === "RETURNED" || m.status === "FAILED" ? "text-red-700" : "text-slate-700"}>
                    {money(lang, m.amount)} · {t.mstatus[m.status]}{m.returnReason ? ` (${m.returnReason})` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
