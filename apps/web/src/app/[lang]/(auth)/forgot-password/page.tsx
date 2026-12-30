import Link from "next/link";
import { getDictionary, getLocale } from "../../dictionaries";
import { ForgotPasswordForm } from "./forgot-password-form";

export default async function ForgotPasswordPage() {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <div className="card mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">{dict.auth.forgot.title}</h1>
      <ForgotPasswordForm lang={lang} t={dict.auth} />
      <p className="text-sm text-slate-600"><Link className="underline" href={`/${lang}/sign-in`}>{dict.auth.forgot.back}</Link></p>
    </div>
  );
}
