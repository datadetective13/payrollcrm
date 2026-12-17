import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPayStub } from "@payroll/service";
import { companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { getDictionary } from "../../../../../../../dictionaries";
import { Loading } from "../../../../loading-text";
import { PrintButton } from "./print-button";

type Props = PageProps<"/[lang]/app/c/[companyId]/payruns/[runId]/stubs/[stubId]">;

export default function StubPage({ params }: Props) {
  return <Suspense fallback={<Loading />}><Stub params={params} /></Suspense>;
}

async function Stub({ params }: { params: Props["params"] }) {
  const { lang, companyId, stubId } = await params;
  const dict = await getDictionary();
  const t = dict.company.stub;
  const p = dict.company.payRuns;
  const { ctx, company } = await companyContext(lang, companyId);
  const data = await getPayStub(ctx, stubId);
  if (!data) notFound();
  const { stub, ytd } = data;
  const row = (label: string, current: unknown, total?: unknown, strong = false) => (
    <tr className={strong ? "font-semibold" : ""}>
      <td className="py-1">{label}</td>
      <td className="text-right">{money(lang, current as string)}</td>
      <td className="text-right text-slate-600">{total === undefined ? "" : money(lang, total as string)}</td>
    </tr>
  );
  const factors = Object.entries(stub.factors as Record<string, string>);

  return (
    <article className="card mx-auto max-w-3xl space-y-6 print:border-0 print:shadow-none">
      <header className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-semibold">{t.title}</h2>
          <p className="text-sm text-slate-600">{t.employer}: {company.legalName}</p>
          <p className="text-sm text-slate-600">{t.employee}: {stub.employeeName} · {dict.company.employees.sin} •••-••{stub.employee.sinLast4.slice(0, 1)}-{stub.employee.sinLast4.slice(1)}</p>
        </div>
        <div className="text-right text-sm">
          <p>{t.payDate}: <strong>{date(lang, stub.payRun.payDate)}</strong></p>
          <p className="text-slate-600">{t.period}: {date(lang, stub.payRun.periodStart)} – {date(lang, stub.payRun.periodEnd)}</p>
          <PrintButton label={t.print} />
        </div>
      </header>

      <table className="w-full text-sm">
        <thead className="border-b text-left text-slate-500"><tr><th className="py-1">{t.earnings}</th><th className="text-right">{t.thisPay}</th><th className="text-right">{t.ytd}</th></tr></thead>
        <tbody>
          {row(stub.hours ? `${t.regular} (${stub.hours.toString()} h)` : t.regular, stub.regularPay)}
          {Number(stub.bonus) > 0 && row(t.bonus, stub.bonus)}
          {row(p.gross, stub.gross, ytd.gross, true)}
        </tbody>
      </table>

      <table className="w-full text-sm">
        <thead className="border-b text-left text-slate-500"><tr><th className="py-1">{t.deductions}</th><th className="text-right">{t.thisPay}</th><th className="text-right">{t.ytd}</th></tr></thead>
        <tbody>
          {row(p.cpp, stub.cpp, ytd.cpp)}
          {Number(stub.cpp2) > 0 || Number(ytd.cpp2 ?? 0) > 0 ? row(p.cpp2, stub.cpp2, ytd.cpp2) : null}
          {row(p.ei, stub.ei, ytd.ei)}
          {row(p.fedTax, stub.federalTax, ytd.federalTax)}
          {row(p.onTax, stub.provincialTax, ytd.provincialTax)}
        </tbody>
      </table>

      <div className="flex items-center justify-between rounded-md bg-emerald-50 p-4">
        <div>
          <p className="text-sm text-emerald-900">{t.netPay}</p>
          <p className="text-xs text-emerald-800">{t.deposited} {stub.bankLast4}</p>
        </div>
        <p className="text-2xl font-bold text-emerald-900">{money(lang, stub.net)}</p>
      </div>

      <p className="text-sm text-slate-600">
        {t.employerContrib}: {p.cpp} {money(lang, stub.employerCpp)}{Number(stub.employerCpp2) > 0 ? ` · ${p.cpp2} ${money(lang, stub.employerCpp2)}` : ""} · {p.ei} {money(lang, stub.employerEi)}
      </p>

      <details className="text-sm print:hidden">
        <summary className="cursor-pointer font-medium">{t.explain}</summary>
        <p className="mt-2 text-xs text-slate-500">{t.explainHelp}</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs md:grid-cols-3">
          {factors.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2"><dt className="text-slate-500">{k}</dt><dd>{/^-?\d+\.\d{3,}$/.test(v) ? Number(v).toFixed(4) : v}</dd></div>
          ))}
        </dl>
      </details>
    </article>
  );
}
