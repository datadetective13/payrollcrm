import type { Company } from "@payroll/db";
import type { getPayStub } from "@payroll/service";
import { Logo } from "@/components/brand";
import { LockIcon } from "@/components/icons";
import { explainStub } from "@/lib/explain";
import { money } from "@/lib/format";
import { payslipModel, type Table } from "@/lib/payslip";
import { fmt, type Dictionary } from "../../../../../dictionaries";

type Slip = NonNullable<Awaited<ReturnType<typeof getPayStub>>>;

/** One payslip in the boxed-table layout: on screen and printed. The PDF uses the same model. */
export function PayslipDocument({ lang, dict, company, slip, className = "" }: {
  lang: string; dict: Dictionary; company: Company; slip: Slip; className?: string;
}) {
  const p = payslipModel(slip, company, dict, lang);
  const t = dict.company.stub;
  const { stub } = slip;
  const factors = stub.factors as Record<string, string>;
  const pct = (v: number) => new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { style: "percent", maximumFractionDigits: 2 }).format(v);
  const lines = p.contractor ? [] : explainStub(factors, {
    payDate: stub.payRun.payDate, federalTax: stub.federalTax.toString(), provincialTax: stub.provincialTax.toString(),
    cpp: stub.cpp.toString(), cpp2: stub.cpp2.toString(), ei: stub.ei.toString(), employerCpp: stub.employerCpp.toString(), employerEi: stub.employerEi.toString(),
  }, t, (v) => money(lang, v), pct);

  return (
    <article className={`card space-y-5 p-6 text-sm print:border-0 print:p-0 print:shadow-none sm:p-8 ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <Logo name={dict.meta.title} className="text-sm text-slate-500" />
        <h1 className="text-lg font-semibold">{p.title}</h1>
      </div>
      <div className="rounded-t-md bg-emerald-700 px-4 py-2 font-semibold text-white print:bg-emerald-700">{p.banner}</div>

      <div className="grid gap-6 border border-slate-200 p-4 sm:grid-cols-2">
        <div className="space-y-4">
          <address className="not-italic leading-relaxed">{p.employer.map((l, i) => <span key={i} className={`block ${i === 0 ? "font-semibold" : ""}`}>{l}</span>)}</address>
        </div>
        <div className="space-y-4">
          <address className="not-italic leading-relaxed">{p.employee.map((l, i) => <span key={i} className={`block ${i === 0 ? "font-semibold" : ""}`}>{l}</span>)}</address>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-0.5">
            {p.details.map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className={k === dict.company.payslip.sin || k === dict.company.payslip.advice ? "font-mono" : ""}>{v}</dd></div>)}
          </dl>
        </div>
      </div>

      {p.taxData && <BoxTable table={p.taxData} />}
      <BoxTable table={p.earnings} />
      {p.deductions ? <BoxTable table={p.deductions} /> : <p className="rounded-md bg-slate-50 p-3 text-slate-600">{p.notes[0]}</p>}
      <table className="w-full border border-slate-300">
        <tbody>
          <tr className="bg-amber-50 font-semibold">
            {p.net.cells.map((c, i) => <td key={i} className={`border-slate-300 px-3 py-2 ${i ? "w-36 text-right tabular-nums" : ""}`}>{c}</td>)}
          </tr>
        </tbody>
      </table>

      {p.vacation && (
        <div className="border border-slate-300">
          <p className="bg-slate-200 px-3 py-1.5 font-semibold">{dict.company.payslip.vacationTitle}</p>
          <dl className="grid grid-cols-2 sm:grid-cols-4">
            {p.vacation.map(([k, v]) => <div key={k} className="border-t border-slate-200 px-3 py-2 sm:border-l sm:first:border-l-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="tabular-nums">{v}</dd></div>)}
          </dl>
        </div>
      )}

      <BoxTable table={p.summary} />
      <BoxTable table={p.distribution} />
      {p.amountInWords && <p className="border border-dashed border-slate-300 px-3 py-2"><span className="text-slate-500">{dict.company.payslip.inWords}: </span><span className="font-medium">{p.amountInWords}</span></p>}
      {!p.contractor && <p className="text-xs text-slate-500">{p.notes[0]}</p>}

      {lines.length > 0 && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-5 no-print">
          <h2 className="font-semibold">{t.explain}</h2>
          <p className="text-xs text-slate-500">{fmt(t.plainHelp, { year: String(stub.payRun.taxYear) })}</p>
          <ol className="list-decimal space-y-2 pl-5 text-slate-700 marker:text-slate-400">
            {lines.map((l) => <li key={l}>{l}</li>)}
          </ol>
          <details className="pt-2">
            <summary className="cursor-pointer text-slate-500 hover:text-slate-800">{t.accountant}</summary>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs md:grid-cols-3">
              {Object.entries(factors).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2"><dt className="text-slate-500">{k}</dt><dd>{/^-?\d+\.\d{3,}$/.test(v) ? Number(v).toFixed(4) : v}</dd></div>
              ))}
            </dl>
          </details>
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-slate-400">
        <span>{p.footer}</span>
        <span className="flex items-center gap-1.5"><LockIcon className="h-3.5 w-3.5" />{t.secure}</span>
      </div>
    </article>
  );
}

function BoxTable({ table }: { table: Table }) {
  return (
    <div className="overflow-x-auto">
      {table.title !== table.head[0] && <h3 className="mb-1 font-semibold">{table.title}</h3>}
      <table className="w-full border border-slate-300">
        <thead>
          <tr className="bg-slate-200 text-left">
            {table.head.map((h, i) => <th key={i} className={`px-3 py-1.5 font-semibold ${table.align[i] === "right" ? "text-right" : ""}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className={`border-t border-slate-200 ${r.strong ? "bg-amber-50 font-semibold" : ""}`}>
              {r.cells.map((c, j) => <td key={j} className={`px-3 py-1.5 ${table.align[j] === "right" ? "text-right tabular-nums" : ""} ${j ? "whitespace-nowrap" : ""}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
