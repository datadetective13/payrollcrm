import Link from "next/link";
import { getDictionary, getLocale } from "../dictionaries";
import { SignOutButton } from "./sign-out-button";

export default async function AppLayout({ children }: LayoutProps<"/[lang]/app">) {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <div className="space-y-8">
      <nav className="flex items-center gap-6 text-sm">
        <Link href={`/${lang}/app`} className="hover:underline">{dict.nav.dashboard}</Link>
        <Link href={`/${lang}/app/security`} className="hover:underline">{dict.nav.security}</Link>
        <span className="flex-1" />
        <SignOutButton lang={lang} label={dict.nav.signOut} />
      </nav>
      {children}
    </div>
  );
}
