"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import type { Dictionary, Locale } from "../../dictionaries";

/** New password from the emailed link. Afterwards the person signs in again (with a code). */
export function ResetPasswordForm({ lang, t }: { lang: Locale; t: Dictionary["auth"] }) {
  const params = useSearchParams();
  const token = params.get("token");
  const [done, setDone] = useState(false);
  const [invalid, setInvalid] = useState(!token || params.get("error") !== null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password"));
    if (newPassword !== String(f.get("confirm"))) return setError(t.reset.mismatch);
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token: token! });
    setPending(false);
    if (error?.code === "INVALID_TOKEN") return setInvalid(true);
    if (error) return setError(error.status === 429 ? t.code.slowDown : (error.message ?? t.genericError));
    setDone(true);
  }

  if (done) {
    return (
      <div className="space-y-4" role="status">
        <p className="text-sm text-emerald-800">{t.reset.done}</p>
        <Link href={`/${lang}/sign-in`} className="btn-primary">{t.reset.signIn}</Link>
      </div>
    );
  }
  if (invalid) {
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm text-red-700">{t.reset.invalid}</p>
        <Link href={`/${lang}/forgot-password`} className="btn-primary">{t.reset.again}</Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="label" htmlFor="password">{t.reset.newPassword}</label>
        <input id="password" name="password" type="password" required minLength={12} autoFocus className="field" autoComplete="new-password" />
        <p className="mt-1 text-xs text-slate-500">{t.passwordHint}</p>
      </div>
      <div><label className="label" htmlFor="confirm">{t.reset.confirm}</label><input id="confirm" name="confirm" type="password" required minLength={12} className="field" autoComplete="new-password" /></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.reset.button}</button>
    </form>
  );
}
