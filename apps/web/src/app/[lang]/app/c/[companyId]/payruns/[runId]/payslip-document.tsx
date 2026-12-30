import { Logo } from "@/components/brand";
import { LockIcon } from "@/components/icons";
import type { Company } from "@payroll/db";
import type { getPayStub } from "@payroll/service";
import { explainStub } from "@/lib/explain";
import { date, money } from "@/lib/format";
import { fmt, type Dictionary } from "../../../../../dictionaries";

type Slip = NonNullable<Awaited<ReturnType<typeof getPayStub>>>;

/** One payslip, as shown on screen and printed (on its own or in the combined download). */
export function PayslipDocument({ lang, dict, company, slip, className = "" }: {
  lang: string; dict: Dictionary; company: Company; slip: Slip; className?: string;
}) {
  const t = dict.company.stub;
  const p = dict.company.payRuns;
  const { stub, ytd } = slip;
  const contractor = stub.workerType === "CONTRACTOR";
  const $ = (v: unknown) => money(lang, v as string);
  const factors = stub.factors as Record<string, string>;
  const pct = (v: number) => new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { style: "percent", maximumFractionDigits: 2 }).format(v);
  const lines = explainStub(factors, {
    payDate: stub.payRun.payDate, federalTax: stub.federalTax.toString(), provincialTax: stub.provincialTax.toString(),
    cpp: stub.cpp.toString(), cpp2: stub.cpp2.toString(), ei: stub.ei.toString(), employerCpp: stub.employerCpp.toString(), employerEi: stub.employerEi.toString(),
  }, t, (v) => money(lang, v), pct);

  const deductions = Number(stub.cpp) + Number(stub.cpp2) + Number(stub.ei) + Number(stub.federalTax) + Number(stub.provincialTax);
  const ytdDeductions = ["cpp", "cpp2", "ei", "federalTax", "provincialTax"].reduce((a, k) => a + Number((ytd as Record<string, unknown>)[k] ?? 0), 0);

  return (
    <article className={`card space-y-6 p-8 print:border-0 print:p-0 print:shadow-none ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div className="space-y-1">
          <Logo name={dict.meta.title} className="text-sm text-slate-500" />
          <h1 className="pt-2 text-xl font-semibold">{contractor ? t.contractorTitle : t.title}</h1>
          <p className="text-sm text-slate-600">{company.legalName}</p>
          {company.addressLine1 && (
            <address className="text-xs not-italic text-slate-500">
              {company.addressLine1}{company.addressLine2 ? `, ${company.addressLine2}` : ""}, {company.city}, {company.province} {company.postalCode}
            </address>
          )}
          {company.businessNumber && <p className="text-xs text-slate-500">{dict.company.details.businessNumber}: {company.businessNumber}</p>}
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate-500">{t.employee}</dt><dd className="font-medium">{stub.employeeName}</dd>
          {stub.employee.sinLast4 && <><dt className="text-slate-500">{dict.company.employees.sin}</dt><dd className="font-mono">•••-••{stub.employee.sinLast4.slice(0, 1)}-{stub.employee.sinLast4.slice(1)}</dd></>}
          {contractor && stub.employee.businessNumber && <><dt className="text-slate-500">{t.businessNumber}</dt><dd className="font-mono">{stub.employee.businessNumber}</dd></>}
          <dt className="text-slate-500">{t.payDate}</dt><dd className="font-medium">{date(lang, stub.payRun.payDate)}</dd>
          <dt className="text-slate-500">{t.period}</dt><dd>{date(lang, stub.payRun.periodStart)} – {date(lang, stub.payRun.periodEnd)}</dd>
        </dl>
      </header>

      <div className="grid gap-8 md:grid-cols-2">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="pb-2 font-medium">{t.earnings}</th><th className="pb-2 text-right font-medium">{t.thisPay}</th><th className="pb-2 text-right font-medium">{t.ytd}</th></tr></thead>
          <tbody>
            <Row lang={lang} label={stub.hours ? `${t.regular} (${stub.hours.toString()} h)` : t.regular} cur={stub.regularPay} />
            {Number(stub.bonus) > 0 && <Row lang={lang} label={t.bonus} cur={stub.bonus} />}
            <Row lang={lang} label={p.gross} cur={stub.gross} total={ytd.gross} strong />
          </tbody>
        </table>
        {contractor ? (
          <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{t.contractorNote}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="pb-2 font-medium">{t.deductions}</th><th className="pb-2 text-right font-medium">{t.thisPay}</th><th className="pb-2 text-right font-medium">{t.ytd}</th></tr></thead>
            <tbody>
              <Row lang={lang} label={p.cpp} cur={stub.cpp} total={ytd.cpp} />
              {(Number(stub.cpp2) > 0 || Number(ytd.cpp2 ?? 0) > 0) && <Row lang={lang} label={p.cpp2} cur={stub.cpp2} total={ytd.cpp2} />}
              <Row lang={lang} label={p.ei} cur={stub.ei} total={ytd.ei} />
              <Row lang={lang} label={p.fedTax} cur={stub.federalTax} total={ytd.federalTax} />
              <Row lang={lang} label={p.onTax} cur={stub.provincialTax} total={ytd.provincialTax} />
              <Row lang={lang} label={dict.company.common.total} cur={deductions} total={ytdDeductions} strong />
            </tbody>
          </table>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-emerald-700 p-5 text-white">
        <div>
          <p className="text-sm text-emerald-100">{t.netPay}</p>
          <p className="text-xs text-emerald-200">{stub.paymentMethod === "CHEQUE" ? t.paidCheque : stub.paymentMethod === "CASH" ? t.paidCash : `${t.deposited} ${stub.bankLast4}`}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-bold tabular-nums">{$(stub.net)}</p>
          <p className="text-xs text-emerald-200">{t.ytd}: {$(ytd.net)}</p>
        </div>
      </div>

      {!contractor && (
        <p className="text-sm text-slate-600">
          {t.employerContrib}: {p.cpp} {$(stub.employerCpp)}{Number(stub.employerCpp2) > 0 ? ` · ${p.cpp2} ${$(stub.employerCpp2)}` : ""} · {p.ei} {$(stub.employerEi)}
        </p>
      )}

      {!contractor && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-5 no-print">
          <h2 className="font-semibold">{t.explain}</h2>
          <p className="text-xs text-slate-500">{fmt(t.plainHelp, { year: String(stub.payRun.taxYear) })}</p>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700 marker:text-slate-400">
            {lines.map((l) => <li key={l}>{l}</li>)}
          </ol>
          <details className="pt-2 text-sm">
            <summary className="cursor-pointer text-slate-500 hover:text-slate-800">{t.accountant}</summary>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs md:grid-cols-3">
              {Object.entries(factors).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2"><dt className="text-slate-500">{k}</dt><dd>{/^-?\d+\.\d{3,}$/.test(v) ? Number(v).toFixed(4) : v}</dd></div>
              ))}
            </dl>
          </details>
        </section>
      )}
      <p className="flex items-center gap-1.5 text-xs text-slate-400"><LockIcon className="h-3.5 w-3.5" />{t.secure}</p>
    </article>
  );
}

function Row({ lang, label, cur, total, strong }: { lang: string; label: string; cur: unknown; total?: unknown; strong?: boolean }) {
  return (
    <tr className={strong ? "border-t font-semibold" : ""}>
      <td className="py-1.5">{label}</td>
      <td className="py-1.5 text-right">{money(lang, cur as string)}</td>
      <td className="py-1.5 text-right text-slate-500">{total === undefined ? "" : money(lang, total as string)}</td>
    </tr>
  );
}
