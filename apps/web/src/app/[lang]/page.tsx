import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { BankIcon, GlobeIcon, PayIcon } from "@/components/icons";
import { getDictionary, getLocale } from "./dictionaries";

export default async function Home() {
  const lang = await getLocale();
  const dict = await getDictionary();
  const h = dict.home;
  const features = [
    { icon: PayIcon, title: h.f1Title, text: h.f1Text },
    { icon: BankIcon, title: h.f2Title, text: h.f2Text },
    { icon: GlobeIcon, title: h.f3Title, text: h.f3Text },
  ];
  return (
    <>
      <PublicHeader lang={lang} title={dict.meta.title} switchLabel={dict.nav.switchLang} signIn={dict.nav.signIn} />
      <main className="mx-auto max-w-6xl px-6">
        <section className="max-w-3xl space-y-6 py-20">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">{h.eyebrow}</p>
          <h1 className="text-5xl font-bold tracking-tight text-slate-900">{h.headline}</h1>
          <p className="text-xl text-slate-600">{h.sub}</p>
          <div className="flex gap-3 pt-2">
            <Link href={`/${lang}/sign-up`} className="btn-primary px-6 py-3 text-base">{h.cta}</Link>
            <Link href={`/${lang}/sign-in`} className="btn-secondary px-6 py-3 text-base">{dict.nav.signIn}</Link>
          </div>
        </section>
        <section className="grid gap-6 pb-20 md:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <div key={title} className="card space-y-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Icon /></span>
              <h2 className="font-semibold">{title}</h2>
              <p className="text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </section>
      </main>
    </>
  );
}
