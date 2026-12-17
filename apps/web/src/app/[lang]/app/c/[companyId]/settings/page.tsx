import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { companyContext, ROLES } from "@/lib/company";
import { getDictionary } from "../../../../dictionaries";
import { saveSettings } from "../actions";
import { Loading } from "../loading-text";

export default function SettingsPage({ params }: PageProps<"/[lang]/app/c/[companyId]/settings">) {
  return <Suspense fallback={<Loading />}><Settings params={params} /></Suspense>;
}

async function Settings({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/settings">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.settings;
  const { company } = await companyContext(lang, companyId, ROLES.manage);
  return (
    <ActionForm action={saveSettings} submitLabel={dict.company.common.save} pendingLabel={dict.company.common.saving} className="card max-w-2xl space-y-5">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <div>
        <label className="label" htmlFor="payFrequency">{t.payFrequency}</label>
        <select id="payFrequency" name="payFrequency" defaultValue={company.payFrequency} className="field">
          {(["WEEKLY", "BIWEEKLY", "SEMIMONTHLY", "MONTHLY"] as const).map((f) => <option key={f} value={f}>{t.freq[f]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="craPayrollAccount">{t.cra}</label>
        <input id="craPayrollAccount" name="craPayrollAccount" required defaultValue={company.craPayrollAccount ?? ""} placeholder="123456789RP0001" className="field font-mono" />
        <p className="mt-1 text-xs text-slate-500">{t.craHelp}</p>
      </div>
      <fieldset className="space-y-3">
        <legend className="font-medium">{t.bankTitle}</legend>
        {company.bankAccountLast4 && <p className="text-sm text-slate-600">{t.current}: {company.bankInstitution}-{company.bankTransit} ••••{company.bankAccountLast4}</p>}
        <div className="grid grid-cols-3 gap-3">
          <div><label className="label" htmlFor="bankInstitution">{t.institution}</label><input id="bankInstitution" name="bankInstitution" required inputMode="numeric" maxLength={3} className="field" /></div>
          <div><label className="label" htmlFor="bankTransit">{t.transit}</label><input id="bankTransit" name="bankTransit" required inputMode="numeric" maxLength={5} className="field" /></div>
          <div><label className="label" htmlFor="bankAccount">{t.account}</label><input id="bankAccount" name="bankAccount" required inputMode="numeric" maxLength={12} className="field" autoComplete="off" /></div>
        </div>
        <p className="text-xs text-amber-800">{dict.company.common.demoTip}: {t.demo}</p>
      </fieldset>
      <fieldset className="space-y-3 rounded-md bg-slate-50 p-4">
        <legend className="font-medium">{t.padTitle}</legend>
        <p className="text-sm text-slate-700">{t.padText}</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="padAccepted" required className="mt-1" /> {t.padAccept}</label>
        <div><label className="label" htmlFor="padSignerName">{t.signer}</label><input id="padSignerName" name="padSignerName" required className="field" autoComplete="name" /></div>
      </fieldset>
    </ActionForm>
  );
}
