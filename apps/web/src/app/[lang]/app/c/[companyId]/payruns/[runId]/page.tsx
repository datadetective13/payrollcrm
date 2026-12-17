import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPayRun, isReadyForPayroll } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { getDictionary } from "../../../../../dictionaries";
import { approveRun, deleteDraft, simulateBank } from "../../actions";
import { Loading } from "../../loading-text";
import { StatusBadge } from "@/components/status-badge";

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
  const returned = run.movements.filter((m) => m.kind === "EMPLOYEE_PAYOUT" && m.status === "RETURNED");

  return (
    <div className="space-y-6">
      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{t.payDate}: {date(lang, run.payDate)}</h2>
            <p className="text-sm text-slate-600">{t.period}: {date(lang, run.periodStart)} – {date(lang, run.periodEnd)}</p>
          </div>
          <StatusBadge status={run.status} label={t.status[run.status]} />
        </div>
        <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
          {([[t.gross, run.totalGross], [t.net, run.totalNet], [t.remittance, run.totalRemittance], [t.funding, run.totalFunding]] as const).map(([label, v]) => (
            <div key={label} className="rounded-md bg-slate-50 p-3"><dt className="text-slate-500">{label}</dt><dd className="text-lg font-semibold">{money(lang, v)}</dd></div>
          ))}
        </dl>

        {run.status === "DRAFT" && (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm text-slate-600">{t.draftHelp}</p>
            {!isReadyForPayroll(company) && <p className="text-sm text-amber-800">{t.needSetup} <Link href={`${base}/settings`} className="underline">{dict.company.nav.settings}</Link></p>}
            <div className="flex flex-wrap gap-3">
              {can(membership.role, "approve") && isReadyForPayroll(company) && (
                <ActionForm action={approveRun} submitLabel={t.approve} pendingLabel={t.approving} confirm={t.approveConfirm}>{hidden}</ActionForm>
              )}
              {can(membership.role, "manage") && (
                <ActionForm action={deleteDraft} submitLabel={t.delete} pendingLabel={t.deleting} submitClassName="btn-secondary">{hidden}</ActionForm>
              )}
            </div>
          </div>
        )}
        {run.status === "APPROVED" && can(membership.role, "approve") && (
          <div className="border-t pt-4">
            <p className="text-sm text-amber-800">{dict.company.common.demoTip}: {t.processHelp}</p>
            <ActionForm action={simulateBank} submitLabel={t.process} pendingLabel={t.processing}>{hidden}</ActionForm>
          </div>
        )}
        {run.status === "FUNDING_FAILED" && <p className="border-t pt-4 text-sm text-red-700">{t.failedHelp}</p>}
      </section>

      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr><th className="py-2">{t.employee}</th><th className="text-right">{t.gross}</th><th className="text-right">{t.cpp}</th><th className="text-right">{t.cpp2}</th><th className="text-right">{t.ei}</th><th className="text-right">{t.fedTax}</th><th className="text-right">{t.onTax}</th><th className="text-right">{t.net}</th><th /></tr>
          </thead>
          <tbody className="divide-y">
            {run.stubs.map((s) => (
              <tr key={s.id}>
                <td className="py-2 font-medium">{s.employeeName}{Number(s.bonus) > 0 && <span className="ml-2 text-xs text-slate-500">+{t.bonus} {money(lang, s.bonus)}</span>}</td>
                <td className="text-right">{money(lang, s.gross)}</td>
                <td className="text-right">{money(lang, s.cpp)}</td>
                <td className="text-right">{money(lang, s.cpp2)}</td>
                <td className="text-right">{money(lang, s.ei)}</td>
                <td className="text-right">{money(lang, s.federalTax)}</td>
                <td className="text-right">{money(lang, s.provincialTax)}</td>
                <td className="text-right font-semibold">{money(lang, s.net)}</td>
                <td className="pl-3 text-right"><Link className="text-emerald-800 hover:underline" href={`${base}/payruns/${run.id}/stubs/${s.id}`}>{t.stub}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {run.movements.length > 0 && (
        <section className="card space-y-3">
          <h3 className="font-medium">{t.moneyTitle}</h3>
          <ul className="divide-y text-sm">
            {run.movements.map((m) => {
              const stub = m.payStubId ? run.stubs.find((s) => s.id === m.payStubId) : null;
              return (
                <li key={m.id} className="flex justify-between py-2">
                  <span>{t.kind[m.kind]}{stub ? `: ${stub.employeeName} (••••${stub.bankLast4})` : ""}</span>
                  <span className={m.status === "RETURNED" || m.status === "FAILED" ? "text-red-700" : "text-slate-700"}>
                    {money(lang, m.amount)} · {t.mstatus[m.status]}{m.returnReason ? ` (${m.returnReason})` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          {returned.length > 0 && <p className="text-sm text-amber-800">{t.returnedHelp}</p>}
          {run.remittances.map((r) => (
            <p key={r.id} className="text-sm">{t.remittanceDue} {date(lang, r.dueDate)}: <strong>{money(lang, r.amount)}</strong> ({dict.company.reports.rstatus[r.status]})</p>
          ))}
        </section>
      )}
    </div>
  );
}
