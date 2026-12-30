import { Suspense } from "react";
import { getDictionary, getLocale } from "../../dictionaries";
import { ResetPasswordForm } from "./reset-password-form";

export default async function ResetPasswordPage() {
  const lang = await getLocale();
  const dict = await getDictionary();
  return (
    <div className="card mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">{dict.auth.reset.title}</h1>
      {/* The token arrives in the URL (?token=…, or ?error=INVALID_TOKEN): read in the browser. */}
      <Suspense fallback={<p className="text-slate-500">…</p>}>
        <ResetPasswordForm lang={lang} t={dict.auth} />
      </Suspense>
    </div>
  );
}
