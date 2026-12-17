import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser, getMemberships } from "@/lib/session";
import { fmt, getDictionary, getLocale } from "../dictionaries";

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const lang = await getLocale();
  const dict = await getDictionary();
  const user = await getCurrentUser(lang);
  const memberships = await getMemberships(user.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{fmt(dict.dashboard.welcome, { name: user.name })}</h1>
      <section className="card space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">{dict.dashboard.yourCompanies}</h2>
          <Link href={`/${lang}/app/onboarding`} className="btn-secondary">{dict.dashboard.addCompany}</Link>
        </div>
        <ul className="divide-y">
          {memberships.map((m) => (
            <li key={m.id} className="flex justify-between py-3 text-sm">
              <Link href={`/${lang}/app/c/${m.company.id}`} className="font-medium text-emerald-800 hover:underline">{m.company.legalName}</Link>
              <span className="text-slate-600">
                {dict.provinces[m.company.province]} · {dict.dashboard.stage[m.company.stage]} · {m.role}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-slate-500">{dict.dashboard.next}</p>
      </section>
    </div>
  );
}
