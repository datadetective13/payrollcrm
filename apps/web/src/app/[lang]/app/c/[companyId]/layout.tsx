import { Suspense } from "react";
import { Skeleton } from "@/components/skeleton";
import { SidebarNav, SidebarNavFallback, type NavItem } from "@/components/sidebar-nav";
import { CompanySwitcher } from "@/components/company-switcher";
import { companyContext } from "@/lib/company";
import { getMemberships } from "@/lib/session";
import { getDictionary } from "../../../dictionaries";

export default function CompanyLayout({ children, params }: LayoutProps<"/[lang]/app/c/[companyId]">) {
  return (
    <div className="grid gap-8 md:grid-cols-[220px_1fr]">
      <aside className="no-print md:sticky md:top-24 md:self-start">
        <Suspense fallback={<div className="space-y-3"><Skeleton className="h-12" /><Skeleton className="h-48" /></div>}>
          <CompanyNav params={params} />
        </Suspense>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

async function CompanyNav({ params }: { params: LayoutProps<"/[lang]/app/c/[companyId]">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const { company, user } = await companyContext(lang, companyId);
  const memberships = await getMemberships(user.id);
  const toItem = (c: { id: string; legalName: string; tradeName: string | null; province: keyof typeof dict.provinces }) => ({ id: c.id, name: c.tradeName ?? c.legalName, region: dict.provinces[c.province] });
  const current = toItem(company);
  const t = dict.company.nav;
  const base = `/${lang}/app/c/${companyId}`;
  const items: NavItem[] = [
    { key: "overview", href: base, label: t.overview },
    { key: "employees", href: `${base}/employees`, label: t.employees },
    { key: "payruns", href: `${base}/payruns`, label: t.payRuns },
    { key: "reports", href: `${base}/reports`, label: t.reports },
    { key: "settings", href: `${base}/settings`, label: t.settings },
  ];
  return (
    <div className="space-y-4">
      <Suspense fallback={<CompanyCardFallback name={current.name} region={current.region} />}>
        <CompanySwitcher lang={lang} current={current} companies={memberships.map((m) => toItem(m.company))}
          labels={{ switchTo: t.switchCompany, allCompanies: t.allCompanies, addCompany: dict.dashboard.addCompany }} />
      </Suspense>
      <Suspense fallback={<SidebarNavFallback items={items} />}>
        <SidebarNav items={items} />
      </Suspense>
    </div>
  );
}

function CompanyCardFallback({ name, region }: { name: string; region: string }) {
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{region}</p>
      <p className="mt-0.5 font-semibold leading-snug">{name}</p>
    </div>
  );
}
