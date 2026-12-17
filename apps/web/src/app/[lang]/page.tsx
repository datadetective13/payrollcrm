import Link from "next/link";
import { getDictionary, getLocale } from "./dictionaries";

export default async function Home() {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <section className="max-w-2xl space-y-6 py-12">
      <h1 className="text-4xl font-bold tracking-tight">{dict.home.headline}</h1>
      <p className="text-lg text-slate-600">{dict.home.sub}</p>
      <div className="flex gap-3">
        <Link href={`/${lang}/sign-up`} className="btn-primary">{dict.home.cta}</Link>
        <Link href={`/${lang}/sign-in`} className="btn-secondary">{dict.nav.signIn}</Link>
      </div>
    </section>
  );
}
