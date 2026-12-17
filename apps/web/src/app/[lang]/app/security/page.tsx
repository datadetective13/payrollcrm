import { Suspense } from "react";
import { getCurrentUser } from "@/lib/session";
import { getDictionary, getLocale } from "../../dictionaries";
import { TwoFactorSetup } from "./two-factor-setup";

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
          <TwoFactorSetup lang={lang} t={{ ...dict.security, password: dict.auth.password, working: dict.auth.working, genericError: dict.auth.genericError }} />
        </>
      )}
    </div>
  );
}
