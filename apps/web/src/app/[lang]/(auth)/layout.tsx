import { PublicHeader } from "@/components/public-header";
import { getDictionary, getLocale } from "../dictionaries";

export default async function AuthLayout({ children }: LayoutProps<"/[lang]">) {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <>
      <PublicHeader lang={lang} title={dict.meta.title} switchLabel={dict.nav.switchLang} />
      <main className="mx-auto max-w-6xl px-6 py-16">{children}</main>
    </>
  );
}
