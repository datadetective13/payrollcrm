"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import QRCode from "react-qr-code";
import { authClient } from "@/lib/auth-client";
import type { Dictionary, Locale } from "../../dictionaries";

type T = Dictionary["security"] & { password: string; working: string; genericError: string };

export function TwoFactorSetup({ lang, t }: { lang: Locale; t: T }) {
  const router = useRouter();
  const [setup, setSetup] = useState<{ totpURI: string; backupCodes: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { data, error } = await authClient.twoFactor.enable({
      password: String(new FormData(e.currentTarget).get("password")),
      method: "totp",
    });
    setPending(false);
    if (error || !data || data.method !== "totp") return setError(error?.message ?? t.genericError);
    setSetup({ totpURI: data.totpURI, backupCodes: data.backupCodes });
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: String(new FormData(e.currentTarget).get("code")) });
    setPending(false);
    if (error) return setError(error.message ?? t.genericError);
    router.push(`/${lang}/app/onboarding`);
    router.refresh();
  }

  if (!setup) {
    return (
      <form onSubmit={start} className="space-y-4">
        <div>
          <label className="label" htmlFor="password">{t.confirmPassword}</label>
          <input id="password" name="password" type="password" required className="field" autoComplete="current-password" />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className="btn-primary" disabled={pending}>{pending ? t.working : t.start}</button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      <p className="text-sm">{t.scan}</p>
      <div className="inline-block rounded bg-white p-3"><QRCode value={setup.totpURI} size={180} /></div>
      <div>
        <p className="mb-2 text-sm">{t.backupCodes}</p>
        <ul className="grid grid-cols-2 gap-1 rounded bg-slate-100 p-3 font-mono text-sm">
          {setup.backupCodes.map((c) => <li key={c}>{c}</li>)}
        </ul>
      </div>
      <input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required className="field tracking-widest" autoComplete="one-time-code" />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? t.working : t.verify}</button>
    </form>
  );
}
