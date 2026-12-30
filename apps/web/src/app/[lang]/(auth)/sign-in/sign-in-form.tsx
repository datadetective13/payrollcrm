"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmailCodeStep, sendCode } from "@/components/email-code-step";
import { authClient } from "@/lib/auth-client";
import type { Dictionary, Locale } from "../../dictionaries";

/** Password, then a 6-digit code emailed to the account's address. */
export function SignInForm({ lang, t }: { lang: Locale; t: Dictionary["auth"] }) {
  const router = useRouter();
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const codeText = { ...t.code, working: t.working, genericError: t.genericError };

  async function onPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    setPending(true);
    setError(null);
    const { data, error } = await authClient.signIn.email({ email, password: String(f.get("password")) });
    if (error) {
      setPending(false);
      return setError(error.message ?? t.genericError);
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      const problem = await sendCode(codeText);
      setPending(false);
      if (problem) return setError(problem);
      return setCodeSentTo(email);
    }
    // Signed up but never confirmed the email: the security page sends the first code.
    router.push(`/${lang}/app`);
  }

  if (codeSentTo) return <EmailCodeStep email={codeSentTo} t={codeText} onVerified={() => router.push(`/${lang}/app`)} />;

  return (
    <form onSubmit={onPassword} className="space-y-4">
      <div><label className="label" htmlFor="email">{t.email}</label><input id="email" name="email" type="email" required className="field" autoComplete="email" /></div>
      <div><label className="label" htmlFor="password">{t.password}</label><input id="password" name="password" type="password" required className="field" autoComplete="current-password" /></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.signInButton}</button>
    </form>
  );
}
