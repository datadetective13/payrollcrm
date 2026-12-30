"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmailCodeStep, sendCode } from "@/components/email-code-step";
import { authClient } from "@/lib/auth-client";
import type { Dictionary, Locale } from "../../dictionaries";

/** Name, email and password, then the emailed code that confirms the address. */
export function SignUpForm({ lang, t }: { lang: Locale; t: Dictionary["auth"] }) {
  const router = useRouter();
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const codeText = { ...t.code, working: t.working, genericError: t.genericError };

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    setPending(true);
    setError(null);
    const { error } = await authClient.signUp.email({ name: String(f.get("name")), email, password: String(f.get("password")), locale: lang });
    if (error) {
      setPending(false);
      return setError(error.message ?? t.genericError);
    }
    // Signed in now; the account can't reach any company data until the code is entered.
    const problem = await sendCode(codeText);
    setPending(false);
    if (problem) return router.push(`/${lang}/app/security`); // can ask for a code again there
    setCodeSentTo(email);
  }

  if (codeSentTo) {
    return <EmailCodeStep email={codeSentTo} t={codeText} onVerified={() => { router.push(`/${lang}/app/onboarding`); router.refresh(); }} />;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div><label className="label" htmlFor="name">{t.name}</label><input id="name" name="name" required className="field" autoComplete="name" /></div>
      <div><label className="label" htmlFor="email">{t.email}</label><input id="email" name="email" type="email" required className="field" autoComplete="email" /></div>
      <div>
        <label className="label" htmlFor="password">{t.password}</label>
        <input id="password" name="password" type="password" required minLength={12} className="field" autoComplete="new-password" />
        <p className="mt-1 text-xs text-slate-500">{t.passwordHint}</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.signUpButton}</button>
    </form>
  );
}
