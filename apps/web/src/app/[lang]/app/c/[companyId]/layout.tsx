import Link from "next/link";
import { Suspense } from "react";
import { companyContext } from "@/lib/company";
import { getDictionary } from "../../../dictionaries";

export default function CompanyLayout({ children, params }: LayoutProps<"/[lang]/app/c/[companyId]">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="h-10" />}>
        <CompanyNav params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function CompanyNav({ params }: { params: LayoutProps<"/[lang]/app/c/[companyId]">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const { company } = await companyContext(lang, companyId);
  const t = dict.company.nav;
  const base = `/${lang}/app/c/${companyId}`;
  const links: [string, string][] = [
    [base, t.overview], [`${base}/employees`, t.employees], [`${base}/payruns`, t.payRuns],
    [`${base}/reports`, t.reports], [`${base}/settings`, t.settings],
  ];
  return (
    <div className="border-b pb-3">
      <p className="text-sm text-slate-500"><Link href={`/${lang}/app`} className="hover:underline">{t.allCompanies}</Link> /</p>
      <h1 className="text-2xl font-semibold">{company.legalName}</h1>
      <nav className="mt-3 flex flex-wrap gap-5 text-sm">
        {links.map(([href, label]) => <Link key={href} href={href} className="text-emerald-800 hover:underline">{label}</Link>)}
      </nav>
    </div>
  );
}
