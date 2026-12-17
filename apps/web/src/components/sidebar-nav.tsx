"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartIcon, HomeIcon, PayIcon, SettingsIcon, UsersIcon } from "./icons";

const ICONS = { overview: HomeIcon, employees: UsersIcon, payruns: PayIcon, reports: ChartIcon, settings: SettingsIcon };
export type NavItem = { key: keyof typeof ICONS; href: string; label: string };

/** Company navigation with the current section highlighted. Render inside <Suspense>. */
export function SidebarNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const overview = items[0]!.href;
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Company">
      {items.map(({ key, href, label }) => {
        const active = href === overview ? pathname === href : pathname.startsWith(href);
        const Icon = ICONS[key];
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className={`h-5 w-5 ${active ? "text-emerald-700" : "text-slate-400"}`} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Static version for the prerendered shell (no active state). */
export function SidebarNavFallback({ items }: { items: NavItem[] }) {
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Company">
      {items.map(({ key, href, label }) => {
        const Icon = ICONS[key];
        return (
          <Link key={key} href={href} className="flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-600">
            <Icon className="h-5 w-5 text-slate-400" />{label}
          </Link>
        );
      })}
    </nav>
  );
}
