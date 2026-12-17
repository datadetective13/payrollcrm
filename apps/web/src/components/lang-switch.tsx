"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { GlobeIcon } from "./icons";

/** Switches EN/FR and keeps you on the same page. Render inside <Suspense> (it reads the URL). */
export function LangSwitch({ lang, label, className = "" }: { lang: string; label: string; className?: string }) {
  const other = lang === "en" ? "fr" : "en";
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const href = pathname.replace(/^\/(en|fr)(?=\/|$)/, `/${other}`) + (search ? `?${search}` : "");
  return <LangLink href={href} other={other} label={label} className={className} />;
}

export function LangLink({ href, other, label, className = "" }: { href: string; other: string; label: string; className?: string }) {
  return (
    <Link href={href} hrefLang={other} lang={other} className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 ${className}`}>
      <GlobeIcon className="h-4 w-4" /> {label}
    </Link>
  );
}
