"use client";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import type { Dictionary } from "@/app/[lang]/dictionaries";

export type CodeText = Dictionary["auth"]["code"] & { working: string; genericError: string };

const RESEND_AFTER = 30; // seconds

/** Better Auth's error codes → our wording, in the person's language. */
export function codeError(t: CodeText, error: { code?: string; status?: number; message?: string }) {
  if (error.status === 429) return t.slowDown;
  switch (error.code) {
    case "INVALID_CODE": return t.invalid;
    case "OTP_HAS_EXPIRED": return t.expired;
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE": return t.tooMany;
    default: return error.message ?? t.genericError;
  }
}

/** Asks the server to email a code to the person signing in (or signed in). */
export async function sendCode(t: CodeText): Promise<string | null> {
  const { error } = await authClient.twoFactor.sendOtp();
  return error ? codeError(t, error) : null;
}

/**
 * "Check your email": enter the 6-digit code that was just sent, or ask for another one after
 * a short wait. Calls `onVerified` once the code is accepted (the session cookie is then set).
 */
export function EmailCodeStep({ email, t, onVerified }: { email: string; t: CodeText; onVerified: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [wait, setWait] = useState(RESEND_AFTER);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    const { error } = await authClient.twoFactor.verifyOtp({ code: String(new FormData(e.currentTarget).get("code")).trim() });
    setPending(false);
    if (error) return setError(codeError(t, error));
    onVerified();
  }

  async function resend() {
    setError(null);
    setNotice(null);
    setWait(RESEND_AFTER);
    const problem = await sendCode(t);
    if (problem) setError(problem);
    else setNotice(t.resent);
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      <div>
        <h2 className="font-medium">{t.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.help.replace("{email}", email)}</p>
      </div>
      <div>
        <label className="label" htmlFor="code">{t.label}</label>
        <input id="code" name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoFocus
          className="field font-mono text-lg tracking-[0.4em]" autoComplete="one-time-code" />
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? t.working : t.button}</button>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-slate-500">{t.spam}</span>
        {wait > 0
          ? <span className="text-slate-500" aria-live="polite">{t.wait.replace("{n}", String(wait))}</span>
          : <button type="button" onClick={resend} className="font-medium text-emerald-700 underline">{t.resend}</button>}
      </div>
    </form>
  );
}
