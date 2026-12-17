import Link from "next/link";
import { Suspense } from "react";
import { isReadyForPayroll, listEmployees, listPayRuns } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { getDictionary } from "../../../dictionaries";
import { addSampleEmployees } from "./actions";
import { Loading } from "./loading-text";

type Params = PageProps<"/[lang]/app/c/[companyId]">["params"];

export default function OverviewPage({ params }: PageProps<"/[lang]/app/c/[companyId]">) {
  return <Suspense fallback={<Loading />}><Overview params={params} /></Suspense>;
}

async function Overview({ params }: { params: Params }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company;
  const { ctx, company, membership } = await companyContext(lang, companyId);
  const [employees, runs] = await Promise.all([listEmployees(ctx), listPayRuns(ctx)]);
  const base = `/${lang}/app/c/${companyId}`;
  const steps = [
    { label: t.overview.stepSettings, done: isReadyForPayroll(company), href: `${base}/settings` },
    { label: t.overview.stepEmployees, done: employees.length > 0, href: `${base}/employees/new` },
    { label: t.overview.stepPayRun, done: runs.some((r) => r.status === "PAID"), href: `${base}/payruns/new` },
  ];

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="card space-y-3">
        <h2 className="font-medium">{t.overview.setupTitle}</h2>
        <ol className="space-y-2 text-sm">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center justify-between gap-4">
              <span className={s.done ? "text-slate-500 line-through" : ""}>{i + 1}. {s.label}</span>
              {s.done ? <span className="text-emerald-700">✓ {t.overview.done}</span> : <Link href={s.href} className="btn-secondary">{t.overview.start}</Link>}
            </li>
          ))}
        </ol>
      </section>

      {employees.length === 0 && can(membership.role, "manage") && (
        <section className="card">
          <h2 className="font-medium">{t.overview.sampleTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{t.overview.sampleHelp}</p>
          <ActionForm action={addSampleEmployees} submitLabel={t.overview.sampleButton} pendingLabel={t.common.working} submitClassName="btn-secondary">
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="companyId" value={companyId} />
          </ActionForm>
        </section>
      )}

      <section className="card md:col-span-2">
        <h2 className="mb-3 font-medium">{t.overview.recentRuns}</h2>
        {runs.length === 0 ? <p className="text-sm text-slate-500">{t.common.none}</p> : (
          <ul className="divide-y text-sm">
            {runs.slice(0, 5).map((r) => (
              <li key={r.id} className="flex justify-between py-2">
                <Link href={`${base}/payruns/${r.id}`} className="font-medium hover:underline">{date(lang, r.payDate)}</Link>
                <span className="text-slate-600">{t.payRuns.status[r.status]} · {money(lang, r.totalGross)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
