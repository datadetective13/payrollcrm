"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmailCodeStep, sendCode, type CodeText } from "@/components/email-code-step";
import type { Locale } from "../../dictionaries";

/** For an account that hasn't entered its first emailed code yet. */
export function ConfirmEmail({ lang, email, t, sendLabel }: { lang: Locale; email: string; t: CodeText; sendLabel: string }) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    setPending(true);
    setError(null);
    const problem = await sendCode(t);
    setPending(false);
    if (problem) return setError(problem);
    setSent(true);
  }

  if (sent) return <EmailCodeStep email={email} t={t} onVerified={() => { router.push(`/${lang}/app/onboarding`); router.refresh(); }} />;
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="button" onClick={send} className="btn-primary" disabled={pending}>{pending ? t.working : sendLabel}</button>
    </div>
  );
}
