import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { companyContext, ROLES } from "@/lib/company";
import { getDictionary } from "../../../../dictionaries";
import { saveCompanyDetails, saveDentalBenefits, saveSettings } from "../actions";
import { Loading } from "../loading-text";

export default function SettingsPage({ params }: PageProps<"/[lang]/app/c/[companyId]/settings">) {
  return <Suspense fallback={<Loading />}><Settings params={params} /></Suspense>;
}

async function Settings({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/settings">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.settings;
  const { company } = await companyContext(lang, companyId, ROLES.manage);
  const d = dict.company.details;
  const field = (name: keyof typeof company & string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} defaultValue={String(company[name] ?? "")} className="field" {...props} /></div>
  );
  return (
    <div className="max-w-2xl space-y-6">
    <ActionForm action={saveCompanyDetails} submitLabel={d.save} pendingLabel={dict.company.common.saving} className="card space-y-5">
      <div>
        <h1 className="page-title">{d.title}</h1>
        <p className="muted mt-1">{d.help}</p>
      </div>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid gap-3 sm:grid-cols-2">
        {field("legalName", d.legalName, { required: true, maxLength: 200, autoComplete: "organization" })}
        {field("tradeName", d.tradeName, { maxLength: 200 })}
      </div>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        {field("addressLine1", d.addressLine1, { required: true, maxLength: 200, autoComplete: "address-line1" })}
        {field("addressLine2", d.addressLine2, { maxLength: 200, autoComplete: "address-line2" })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("city", d.city, { required: true, autoComplete: "address-level2" })}
        <div>
          <label className="label" htmlFor="province">{d.province}</label>
          <input id="province" value={dict.provinces[company.province]} readOnly disabled className="field bg-slate-50 text-slate-500" />
        </div>
        {field("postalCode", d.postalCode, { required: true, maxLength: 7, placeholder: "M5V 2T6", autoComplete: "postal-code", className: "field uppercase" })}
      </div>
      <p className="-mt-3 text-xs text-slate-500">{d.provinceHelp}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("phone", d.phone, { type: "tel", autoComplete: "tel" })}
        {field("contactEmail", d.contactEmail, { type: "email", autoComplete: "email" })}
      </div>
    </ActionForm>
    <ActionForm action={saveSettings} submitLabel={dict.company.common.save} pendingLabel={dict.company.common.saving} className="card space-y-5">
      <h2 className="page-title">{t.title}</h2>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <div>
        <label className="label" htmlFor="payFrequency">{t.payFrequency}</label>
        <select id="payFrequency" name="payFrequency" defaultValue={company.payFrequency} className="field">
          {(["WEEKLY", "BIWEEKLY", "SEMIMONTHLY", "MONTHLY"] as const).map((f) => <option key={f} value={f}>{t.freq[f]}</option>)}
        </select>
        <p className="mt-1 text-xs text-slate-500">{t.payFrequencyHelp}</p>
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
    <ActionForm action={saveDentalBenefits} submitLabel={t.dental.save} pendingLabel={dict.company.common.saving} className="card space-y-4">
      <h2 className="page-title" id="year-end">{t.dental.title}</h2>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <fieldset className="space-y-2">
        <legend className="font-medium">{t.dental.legend}</legend>
        <p className="text-sm text-slate-600">{t.dental.help}</p>
        <div className="grid gap-2 pt-1">
          {(["1", "2", "3", "4", "5"] as const).map((code) => (
            <label key={code} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
              <input type="radio" name="dentalBenefitsCode" value={code} required defaultChecked={String(company.dentalBenefitsCode) === code} className="accent-emerald-700" />
              <span className="w-6 font-mono font-semibold text-slate-500">{code}</span>
              <span>{t.dental.codes[code]}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500">{t.dental.exceptions}</p>
      </fieldset>
    </ActionForm>
    </div>
  );
}
