"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type SwitcherCompany = { id: string; name: string; region: string };

/** Pages that exist in every company; deeper pages (a pay run, a person) go to their section. */
const SECTIONS = new Set(["employees", "payruns", "reports", "settings"]);

/**
 * Company card that opens a list of the user's other companies. Switching keeps you in the
 * same section. Works without JavaScript (<details>); render inside <Suspense>.
 */
export function CompanySwitcher({ lang, current, companies, labels }: {
  lang: string; current: SwitcherCompany; companies: SwitcherCompany[];
  labels: { switchTo: string; allCompanies: string; addCompany: string };
}) {
  const pathname = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  const section = pathname.split(`/c/${current.id}/`)[1]?.split("/")[0];
  const target = (id: string) => `/${lang}/app/c/${id}${section && SECTIONS.has(section) ? `/${section}` : ""}`;

  // Close on navigation and when clicking elsewhere.
  useEffect(() => { if (ref.current) ref.current.open = false; }, [pathname]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  return (
    <details ref={ref} className="group relative">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl border bg-white p-4 shadow-sm hover:border-emerald-300" aria-label={labels.switchTo}>
        <span className="min-w-0">
          <span className="block text-xs font-medium uppercase tracking-wide text-slate-400">{current.region}</span>
          <span className="mt-0.5 block truncate font-semibold leading-snug">{current.name}</span>
        </span>
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180" fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" /></svg>
      </summary>
      <div className="absolute inset-x-0 z-40 mt-2 rounded-xl border bg-white p-2 text-sm shadow-lg">
        <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-slate-400">{labels.switchTo}</p>
        <ul className="max-h-72 overflow-y-auto">
          {companies.map((c) => (
            <li key={c.id}>
              <Link href={target(c.id)} aria-current={c.id === current.id ? "true" : undefined}
                className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 ${c.id === current.id ? "bg-emerald-50 font-medium text-emerald-800" : "hover:bg-slate-100"}`}>
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 text-xs text-slate-400">{c.id === current.id ? "✓" : c.region}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-1 border-t pt-1">
          <Link href={`/${lang}/app`} className="block rounded-md px-3 py-2 text-slate-600 hover:bg-slate-100">{labels.allCompanies}</Link>
          <Link href={`/${lang}/app/onboarding`} className="block rounded-md px-3 py-2 text-emerald-700 hover:bg-slate-100">+ {labels.addCompany}</Link>
        </div>
      </div>
    </details>
  );
}
