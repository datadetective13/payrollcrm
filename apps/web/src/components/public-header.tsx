import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "./brand";
import { LangLink, LangSwitch } from "./lang-switch";

export function PublicHeader({ lang, title, switchLabel, signIn }: { lang: string; title: string; switchLabel: string; signIn?: string }) {
  const other = lang === "en" ? "fr" : "en";
  return (
    <header className="border-b bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href={`/${lang}`}><Logo name={title} /></Link>
        <div className="flex items-center gap-3">
          <Suspense fallback={<LangLink href={`/${other}`} other={other} label={switchLabel} />}>
            <LangSwitch lang={lang} label={switchLabel} />
          </Suspense>
          {signIn && <Link href={`/${lang}/sign-in`} className="btn-secondary">{signIn}</Link>}
        </div>
      </div>
    </header>
  );
}
