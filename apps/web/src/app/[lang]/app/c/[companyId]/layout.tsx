import { Suspense } from "react";
import { Skeleton } from "@/components/skeleton";
import { SidebarNav, SidebarNavFallback, type NavItem } from "@/components/sidebar-nav";
import { companyContext } from "@/lib/company";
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
  const { company } = await companyContext(lang, companyId);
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
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{dict.provinces[company.province]}</p>
        <p className="mt-0.5 font-semibold leading-snug">{company.tradeName ?? company.legalName}</p>
      </div>
      <Suspense fallback={<SidebarNavFallback items={items} />}>
        <SidebarNav items={items} />
      </Suspense>
    </div>
  );
}
