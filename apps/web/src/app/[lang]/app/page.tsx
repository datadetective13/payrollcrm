import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { ArrowRightIcon, PlusIcon, SparkIcon } from "@/components/icons";
import { PageSkeleton } from "@/components/skeleton";
import { getCurrentUser, getMemberships } from "@/lib/session";
import { fmt, getDictionary, getLocale } from "../dictionaries";
import { createDemo } from "./demo-actions";

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const lang = await getLocale();
  const dict = await getDictionary();
  const user = await getCurrentUser(lang);
  const memberships = await getMemberships(user.id);
  const t = dict.dashboard;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <h1 className="page-title">{fmt(t.welcome, { name: user.name.split(" ")[0] ?? user.name })}</h1>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-slate-700">{t.yourCompanies}</h2>
          <Link href={`/${lang}/app/onboarding`} className="btn-secondary gap-2"><PlusIcon className="h-4 w-4" />{t.addCompany}</Link>
        </div>
        {memberships.length === 0 ? (
          <p className="card text-sm text-slate-500">{t.empty}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {memberships.map((m) => (
              <li key={m.id}>
                <Link href={`/${lang}/app/c/${m.company.id}`} className="card group flex items-center justify-between gap-4 transition hover:border-emerald-300 hover:shadow-md">
                  <div>
                    <p className="font-semibold">{m.company.legalName}</p>
                    <p className="mt-1 text-sm text-slate-500">{dict.provinces[m.company.province]} · {t.stage[m.company.stage]}</p>
                  </div>
                  <ArrowRightIcon className="h-5 w-5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card flex flex-col gap-4 border-dashed bg-gradient-to-br from-emerald-50 to-white sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-700"><SparkIcon /></span>
          <div>
            <h2 className="font-semibold">{t.demoTitle}</h2>
            <p className="mt-1 max-w-xl text-sm text-slate-600">{t.demoText}</p>
          </div>
        </div>
        <ActionForm action={createDemo} submitLabel={t.demoButton} pendingLabel={t.demoWorking} className="shrink-0 [&>button]:mt-0">
          <input type="hidden" name="lang" value={lang} />
        </ActionForm>
      </section>
    </div>
  );
}
