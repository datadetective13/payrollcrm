import Link from "next/link";
import { getDictionary, getLocale } from "../../dictionaries";
import { SignInForm } from "./sign-in-form";

export default async function SignInPage() {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <div className="card mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">{dict.auth.signInTitle}</h1>
      <SignInForm lang={lang} t={dict.auth} />
      <p className="text-sm text-slate-600">
        {dict.auth.noAccount} <Link className="underline" href={`/${lang}/sign-up`}>{dict.nav.signUp}</Link>
      </p>
    </div>
  );
}
