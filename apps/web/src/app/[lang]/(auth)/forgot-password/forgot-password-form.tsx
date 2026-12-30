"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import type { Dictionary, Locale } from "../../dictionaries";

/** Asks for a reset link. The answer is the same whether or not the email has an account. */
export function ForgotPasswordForm({ lang, t }: { lang: Locale; t: Dictionary["auth"] }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: `/${lang}/reset-password` });
    setPending(false);
    if (error) return setError(error.status === 429 ? t.code.slowDown : (error.message ?? t.genericError));
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="space-y-2" role="status">
        <p className="text-sm text-slate-700">{t.forgot.sent.replace("{email}", sentTo)}</p>
        <p className="text-sm text-slate-500">{t.forgot.spam}</p>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="text-sm text-slate-600">{t.forgot.help}</p>
      <div><label className="label" htmlFor="email">{t.email}</label><input id="email" name="email" type="email" required autoFocus className="field" autoComplete="email" /></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.forgot.button}</button>
    </form>
  );
}
