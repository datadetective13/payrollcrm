import type { Metadata } from "next";
import Link from "next/link";
import "../globals.css";
import { getDictionary, getLocale, LOCALES } from "./dictionaries";

export async function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const dict = await getDictionary();
  return { title: dict.meta.title, description: dict.meta.description };
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const lang = await getLocale();
  const dict = await getDictionary();
  const other = lang === "en" ? "fr" : "en";
  return (
    <html lang={lang}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
            <Link href={`/${lang}`} className="font-semibold">{dict.meta.title}</Link>
            <Link href={`/${other}`} className="text-sm text-slate-600 hover:underline" hrefLang={other}>
              {dict.nav.switchLang}
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
      </body>
    </html>
  );
}
