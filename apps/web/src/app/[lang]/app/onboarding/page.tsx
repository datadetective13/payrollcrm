import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { getCurrentUser } from "@/lib/session";
import { getDictionary, getLocale } from "../../dictionaries";
import { createCompany } from "./actions";

const PROVINCES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] as const;
// Quebec (QPP, QPIP, RL-1, Revenu Québec) comes after launch.
const SUPPORTED = new Set<string>(PROVINCES.filter((p) => p !== "QC"));

export default function OnboardingPage() {
  return (
    <Suspense fallback={<p className="text-slate-500">…</p>}>
      <Onboarding />
    </Suspense>
  );
}

async function Onboarding() {
  const lang = await getLocale();
  const dict = await getDictionary();
  await getCurrentUser(lang);
  return (
    <ActionForm action={createCompany} submitLabel={dict.onboarding.create} pendingLabel={dict.auth.working} className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-2xl font-semibold">{dict.onboarding.title}</h1>
      <input type="hidden" name="lang" value={lang} />
      <div>
        <label className="label" htmlFor="legalName">{dict.onboarding.legalName}</label>
        <input id="legalName" name="legalName" required maxLength={200} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="province">{dict.onboarding.province}</label>
        <select id="province" name="province" required defaultValue="ON" className="field">
          {PROVINCES.map((p) => (
            <option key={p} value={p} disabled={!SUPPORTED.has(p)}>
              {dict.provinces[p]}{SUPPORTED.has(p) ? "" : ` (${dict.onboarding.quebecNote})`}
            </option>
          ))}
        </select>
      </div>
    </ActionForm>
  );
}
