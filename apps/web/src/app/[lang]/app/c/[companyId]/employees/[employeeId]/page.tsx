import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getEmployee } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
import { Initials } from "@/components/initials";
import { StatusBadge } from "@/components/status-badge";
import { can, companyContext } from "@/lib/company";
import { date, isoDate, money } from "@/lib/format";
import { fmt, getDictionary } from "../../../../../dictionaries";
import { deactivate, reactivate, removeEmployee } from "../../actions";
import { Loading } from "../../loading-text";
import { rateSuffix, WorkerStatus, WorkerTypeBadge } from "../worker-status";

type Props = PageProps<"/[lang]/app/c/[companyId]/employees/[employeeId]">;

export default function EmployeePage({ params }: Props) {
  return <Suspense fallback={<Loading />}><Employee params={params} /></Suspense>;
}

async function Employee({ params }: { params: Props["params"] }) {
  const { lang, companyId, employeeId } = await params;
  const dict = await getDictionary();
  const t = dict.company.employees;
  const { ctx, membership } = await companyContext(lang, companyId);
  const data = await getEmployee(ctx, employeeId);
  if (!data) notFound();
  const { employee: e, stubs, canDelete, vacationBank } = data;
  const name = `${e.firstName} ${e.lastName}`;
  const base = `/${lang}/app/c/${companyId}`;
  const manage = can(membership.role, "manage");
  const hidden = (<><input type="hidden" name="lang" value={lang} /><input type="hidden" name="companyId" value={companyId} /><input type="hidden" name="employeeId" value={e.id} /></>);
  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[11rem_1fr] gap-3 py-2"><dt className="text-slate-500">{label}</dt><dd>{value}</dd></div>
  );
  const notSet = <span className="text-slate-400">{dict.company.common.notSet}</span>;

  return (
    <div className="space-y-6">
      <Link href={`${base}/employees`} className="text-sm text-slate-500 hover:text-slate-800">← {t.back}</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Initials first={e.firstName} last={e.lastName} />
          <div>
            <h1 className="page-title">{name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <WorkerTypeBadge t={t} workerType={e.workerType} />
              <WorkerStatus lang={lang} t={t} active={e.active} endDate={e.endDate} />
            </div>
          </div>
        </div>
        {manage && <Link href={`${base}/employees/${e.id}/edit`} className="btn-primary">{dict.company.common.edit}</Link>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="font-medium">{t.details}</h2>
          <dl className="mt-2 divide-y text-sm">
            {row(t.pay, <>{money(lang, e.payRate)} <span className="text-slate-500">{rateSuffix(t, e.payType)}</span>{e.defaultHours ? <span className="text-slate-500"> · {e.defaultHours.toString()} h</span> : null}</>)}
            {e.occupation && row(t.occupationShort, e.occupation)}
            {row(t.payFrequency, dict.company.settings.freq[e.payFrequency])}
            {row(t.paymentMethod, t.method[e.paymentMethod])}
            {row(t.startDate, date(lang, e.startDate))}
            {row(t.ended, e.endDate ? date(lang, e.endDate) : notSet)}
            {row(t.emailShort, e.email ?? notSet)}
            {row(t.homeAddressShort, e.addressLine1 ? (
              <address className="not-italic">{e.addressLine1}{e.addressLine2 ? `, ${e.addressLine2}` : ""}<br />{e.city}, {e.addressProvince} {e.postalCode}</address>
            ) : notSet)}
            {e.workerType === "EMPLOYEE" && row(t.vacationTitle, <>
              {t.vacationMode[e.vacationMode]}
              {e.vacationMode !== "TIME_OFF" && <span className="text-slate-500"> · {e.vacationRate ? `${Math.round(Number(e.vacationRate) * 10_000) / 100}%` : t.vacationAuto}</span>}
              {e.vacationMode === "ACCRUED" && <span className="block text-slate-600">{t.vacationBank}: {money(lang, vacationBank)}</span>}
            </>)}
            {row(t.sin, e.sinLast4 ? <span className="font-mono">•••-••{e.sinLast4.slice(0, 1)}-{e.sinLast4.slice(1)}</span> : notSet)}
            {e.workerType === "CONTRACTOR" && row(t.businessNumberShort, e.businessNumber ? <span className="font-mono">{e.businessNumber}</span> : notSet)}
            {row(t.bank, e.bankAccountLast4 ? <span className="font-mono">{e.bankInstitution}-{e.bankTransit} ••••{e.bankAccountLast4}</span> : notSet)}
            {e.workerType === "EMPLOYEE" && row(t.td1Title, [e.td1FederalClaim ? `${t.td1Federal}: ${money(lang, e.td1FederalClaim)}` : null, e.td1OntarioClaim ? `${t.td1Ontario}: ${money(lang, e.td1OntarioClaim)}` : null].filter(Boolean).join(" · ") || t.td1Basic)}
          </dl>
        </section>

        {manage && (
          <section className="space-y-4">
            {e.active ? (
              <div className="card space-y-2">
                <h2 className="font-medium">{t.deactivateTitle}</h2>
                <p className="text-sm text-slate-600">{t.deactivateHelp}</p>
                <ActionForm action={deactivate} submitLabel={t.deactivate} pendingLabel={dict.company.common.working} submitClassName="btn-secondary w-full">
                  {hidden}
                  <label className="label mt-2" htmlFor="endDate">{t.ended}</label>
                  <input id="endDate" name="endDate" type="date" required defaultValue={e.endDate ? isoDate(e.endDate) : isoDate(new Date())} className="field" />
                </ActionForm>
              </div>
            ) : (
              <div className="card space-y-2">
                <h2 className="font-medium">{t.reactivate}</h2>
                <p className="text-sm text-slate-600">{t.reactivateHelp}</p>
                <ActionForm action={reactivate} submitLabel={t.reactivate} pendingLabel={dict.company.common.working} submitClassName="btn-secondary w-full">{hidden}</ActionForm>
              </div>
            )}
            <div className="card space-y-2">
              <h2 className="font-medium">{t.deleteTitle}</h2>
              {canDelete ? (
                <>
                  <p className="text-sm text-slate-600">{t.deleteHelp}</p>
                  <ActionForm
                    action={removeEmployee} submitLabel={t.delete} pendingLabel={dict.company.common.working} submitClassName="btn-danger w-full"
                    confirm={{ title: fmt(t.deleteConfirmTitle, { name }), body: t.deleteConfirmBody, confirmLabel: t.delete, cancelLabel: dict.company.common.cancel }}
                  >{hidden}</ActionForm>
                </>
              ) : <p className="text-sm text-slate-600">{fmt(t.deleteKeep, { name })}</p>}
            </div>
          </section>
        )}
      </div>

      <section className="card overflow-x-auto p-0">
        <h2 className="px-5 pt-5 font-medium">{t.payHistory}</h2>
        {stubs.length === 0 ? <p className="p-5 text-sm text-slate-500">{t.noPays}</p> : (
          <table className="mt-3 w-full text-sm">
            <thead className="border-y bg-slate-50"><tr>
              <th className="th">{dict.company.payRuns.payDate}</th><th className="th">Status</th>
              <th className="th text-right">{dict.company.payRuns.gross}</th><th className="th text-right">{dict.company.payRuns.net}</th><th className="th" />
            </tr></thead>
            <tbody className="divide-y">
              {stubs.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="td"><Link href={`${base}/payruns/${s.payRunId}`} className="font-medium text-emerald-800 hover:underline">{date(lang, s.payRun.payDate)}</Link></td>
                  <td className="td"><StatusBadge status={s.payRun.status} label={dict.company.payRuns.status[s.payRun.status]} /></td>
                  <td className="td text-right">{money(lang, s.gross)}</td>
                  <td className="td text-right font-medium">{money(lang, s.net)}</td>
                  <td className="td text-right"><Link className="text-emerald-700 hover:underline" href={`${base}/payruns/${s.payRunId}/stubs/${s.id}`}>{dict.company.payRuns.stub}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
