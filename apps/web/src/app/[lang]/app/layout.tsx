import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand";
import { Flash } from "@/components/flash";
import { LangLink, LangSwitch } from "@/components/lang-switch";
import { getCurrentUser } from "@/lib/session";
import { getDictionary, getLocale } from "../dictionaries";
import { SignOutButton } from "./sign-out-button";

export default async function AppLayout({ children }: LayoutProps<"/[lang]/app">) {
  const lang = await getLocale();
  const dict = await getDictionary();
  const other = lang === "en" ? "fr" : "en";
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-white/90 backdrop-blur no-print">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <Link href={`/${lang}/app`}><Logo name={dict.meta.title} /></Link>
          <div className="flex items-center gap-2">
            <Suspense fallback={<LangLink href={`/${other}/app`} other={other} label={dict.nav.switchLang} />}>
              <LangSwitch lang={lang} label={dict.nav.switchLang} />
            </Suspense>
            <Suspense fallback={<span className="h-8 w-8 rounded-full bg-slate-100" />}>
              <UserMenu lang={lang} labels={{ security: dict.nav.security, signOut: dict.nav.signOut }} />
            </Suspense>
          </div>
        </div>
      </header>
      <Suspense fallback={null}>
        <Flash messages={dict.flash} />
      </Suspense>
      <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
    </>
  );
}

async function UserMenu({ lang, labels }: { lang: string; labels: { security: string; signOut: string } }) {
  const user = await getCurrentUser(lang, { require2fa: false });
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <details className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-slate-100">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">{initials}</span>
        <span className="hidden text-sm font-medium sm:inline">{user.name}</span>
      </summary>
      <div className="absolute right-0 mt-2 w-56 rounded-xl border bg-white p-2 text-sm shadow-lg">
        <p className="truncate px-3 py-2 text-slate-500">{user.email}</p>
        <Link href={`/${lang}/app/security`} className="block rounded-md px-3 py-2 hover:bg-slate-100">{labels.security}</Link>
        <div className="rounded-md px-3 py-2 hover:bg-slate-100"><SignOutButton lang={lang} label={labels.signOut} /></div>
      </div>
    </details>
  );
}
