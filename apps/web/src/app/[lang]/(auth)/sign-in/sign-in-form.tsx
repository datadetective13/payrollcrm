"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import type { Dictionary, Locale } from "../../dictionaries";

export function SignInForm({ lang, t }: { lang: Locale; t: Dictionary["auth"] }) {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "totp">("password");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { data, error } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    setPending(false);
    if (error) return setError(error.message ?? t.genericError);
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return setStep("totp");
    router.push(`/${lang}/app`);
  }

  async function onTotp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: String(f.get("code")) });
    setPending(false);
    if (error) return setError(error.message ?? t.genericError);
    router.push(`/${lang}/app`);
  }

  if (step === "totp") {
    return (
      <form onSubmit={onTotp} className="space-y-4">
        <h2 className="font-medium">{t.totpTitle}</h2>
        <p className="text-sm text-slate-600">{t.totpHelp}</p>
        <input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoFocus className="field tracking-widest" autoComplete="one-time-code" />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.totpButton}</button>
      </form>
    );
  }

  return (
    <form onSubmit={onPassword} className="space-y-4">
      <div><label className="label" htmlFor="email">{t.email}</label><input id="email" name="email" type="email" required className="field" autoComplete="email" /></div>
      <div><label className="label" htmlFor="password">{t.password}</label><input id="password" name="password" type="password" required className="field" autoComplete="current-password" /></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.signInButton}</button>
    </form>
  );
}
