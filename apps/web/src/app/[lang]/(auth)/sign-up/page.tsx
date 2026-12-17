import Link from "next/link";
import { getDictionary, getLocale } from "../../dictionaries";
import { SignUpForm } from "./sign-up-form";

export default async function SignUpPage() {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <div className="card mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">{dict.auth.signUpTitle}</h1>
      <SignUpForm lang={lang} t={dict.auth} />
      <p className="text-sm text-slate-600">
        {dict.auth.haveAccount} <Link className="underline" href={`/${lang}/sign-in`}>{dict.nav.signIn}</Link>
      </p>
    </div>
  );
}
