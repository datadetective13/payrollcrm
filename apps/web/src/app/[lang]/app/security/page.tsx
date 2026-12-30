import { Suspense } from "react";
import { getCurrentUser } from "@/lib/session";
import { getDictionary, getLocale } from "../../dictionaries";
import { ConfirmEmail } from "./confirm-email";

export default function SecurityPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">…</p>}>
      <Security />
    </Suspense>
  );
}

async function Security() {
  const lang = await getLocale();
  const dict = await getDictionary();
  const user = await getCurrentUser(lang, { require2fa: false });
  return (
    <div className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-2xl font-semibold">{dict.security.title}</h1>
      {user.twoFactorEnabled ? (
        <p className="text-emerald-800">{dict.security.enabled}</p>
      ) : (
        <>
          <p className="text-sm text-slate-600">{dict.security.required}</p>
          <ConfirmEmail lang={lang} email={user.email} sendLabel={dict.security.send} t={{ ...dict.auth.code, working: dict.auth.working, genericError: dict.auth.genericError }} />
        </>
      )}
    </div>
  );
}
