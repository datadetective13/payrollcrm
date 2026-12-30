"use client";
import { useState } from "react";
import type { Dictionary } from "../../../../dictionaries";

type WorkerType = "EMPLOYEE" | "CONTRACTOR";
type PayType = "SALARY" | "HOURLY" | "FIXED";
type Method = "DIRECT_DEPOSIT" | "CHEQUE" | "CASH";
type Frequency = "WEEKLY" | "BIWEEKLY" | "SEMIMONTHLY" | "MONTHLY";
type Vacation = "PAID_OUT" | "ACCRUED" | "TIME_OFF";
const PROVINCES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] as const;

const PAY_TYPES: Record<WorkerType, PayType[]> = { EMPLOYEE: ["SALARY", "HOURLY"], CONTRACTOR: ["HOURLY", "FIXED"] };

/** What's on file when editing. Never contains the SIN or account number: only the last 4. */
export type WorkerDefaults = {
  workerType: WorkerType; firstName: string; lastName: string; email: string | null;
  startDate: string; endDate: string | null; payType: PayType; payRate: string; defaultHours: string | null;
  payFrequency: Frequency; paymentMethod: Method; businessNumber: string | null;
  sinLast4: string | null; bankInstitution: string | null; bankTransit: string | null; bankAccountLast4: string | null;
  td1FederalClaim: string | null; td1OntarioClaim: string | null; additionalTax: string | null;
  occupation: string | null; addressLine1: string | null; addressLine2: string | null; city: string | null;
  addressProvince: string | null; postalCode: string | null; vacationMode: Vacation; vacationRate: string | null;
  /** Someone who has been paid can't switch between employee and contractor */
  typeLocked: boolean;
};

/** Every field of the add/edit person form (the form and its hidden inputs are the page's). */
export function WorkerFields({ dict, provinces, companyFrequency, existing }: {
  dict: Dictionary["company"]; provinces: Dictionary["provinces"]; companyFrequency: Frequency; existing?: WorkerDefaults;
}) {
  const t = dict.employees;
  const s = dict.settings;
  const [workerType, setWorkerType] = useState<WorkerType>(existing?.workerType ?? "EMPLOYEE");
  const [payType, setPayType] = useState<PayType>(existing?.payType ?? "SALARY");
  const [method, setMethod] = useState<Method>(existing?.paymentMethod ?? "DIRECT_DEPOSIT");
  const contractor = workerType === "CONTRACTOR";
  const [vacation, setVacation] = useState<Vacation | null>(existing?.vacationMode ?? null);
  const effectivePayType = PAY_TYPES[workerType].includes(payType) ? payType : PAY_TYPES[workerType][0]!;

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} className="field" {...props} /></div>
  );
  const payTypeLabel = { SALARY: t.salary, HOURLY: t.hourly, FIXED: t.fixed };
  const rateLabel = { SALARY: t.annualSalary, HOURLY: t.hourlyRate, FIXED: t.fixedAmount };
  const hasBank = Boolean(existing?.bankAccountLast4);
  // Until chosen, follow the pay type: hourly → paid with every pay, salary → time off.
  const vacationMode: Vacation = vacation ?? (effectivePayType === "HOURLY" ? "PAID_OUT" : "TIME_OFF");

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="label">{t.workerType}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["EMPLOYEE", "CONTRACTOR"] as const).map((v) => (
            <label key={v} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${workerType === v ? "border-emerald-600 bg-emerald-50" : "border-slate-200"} ${existing?.typeLocked && workerType !== v ? "cursor-not-allowed opacity-50" : ""}`}>
              <input type="radio" name="workerType" value={v} checked={workerType === v} disabled={existing?.typeLocked && workerType !== v} onChange={() => setWorkerType(v)} className="mt-1 accent-emerald-700" />
              <span><span className="block font-medium">{v === "EMPLOYEE" ? t.employee : t.contractor}</span><span className="text-slate-600">{v === "EMPLOYEE" ? t.employeeHelp : t.contractorHelp}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        {field("firstName", t.firstName, { required: true, autoComplete: "off", defaultValue: existing?.firstName })}
        {field("lastName", t.lastName, { required: true, autoComplete: "off", defaultValue: existing?.lastName })}
        {field("email", t.email, { type: "email", autoComplete: "off", defaultValue: existing?.email ?? "" })}
        {field("startDate", t.startDate, { type: "date", required: true, defaultValue: existing?.startDate })}
        {existing && field("endDate", t.endDate, { type: "date", defaultValue: existing.endDate ?? "" })}
        {field("occupation", t.occupation, { maxLength: 100, defaultValue: existing?.occupation ?? "" })}
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t.homeAddress}</legend>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          {field("addressLine1", t.addressLine1, { maxLength: 200, autoComplete: "off", defaultValue: existing?.addressLine1 ?? "" })}
          {field("addressLine2", t.addressLine2, { maxLength: 200, autoComplete: "off", defaultValue: existing?.addressLine2 ?? "" })}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {field("city", t.city, { maxLength: 100, autoComplete: "off", defaultValue: existing?.city ?? "" })}
          <div>
            <label className="label" htmlFor="addressProvince">{t.addressProvince}</label>
            <select id="addressProvince" name="addressProvince" defaultValue={existing?.addressProvince ?? "ON"} className="field">
              {PROVINCES.map((p) => <option key={p} value={p}>{provinces[p]}</option>)}
            </select>
          </div>
          {field("postalCode", t.postalCode, { maxLength: 7, placeholder: "M5V 2T6", autoComplete: "off", defaultValue: existing?.postalCode ?? "", className: "field uppercase" })}
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="label">{t.payType}</legend>
        <div className="flex gap-4 text-sm">
          {PAY_TYPES[workerType].map((v) => (
            <label key={v} className="flex items-center gap-2">
              <input type="radio" name="payType" value={v} checked={effectivePayType === v} onChange={() => setPayType(v)} className="accent-emerald-700" />
              {payTypeLabel[v]}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {field("payRate", rateLabel[effectivePayType], { required: true, inputMode: "decimal", defaultValue: existing?.payRate })}
          {effectivePayType === "HOURLY" && field("defaultHours", t.defaultHours, { inputMode: "decimal", defaultValue: existing?.defaultHours ?? "" })}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="payFrequency">{t.payFrequency}</label>
          <select id="payFrequency" name="payFrequency" defaultValue={existing?.payFrequency ?? companyFrequency} className="field">
            {(["WEEKLY", "BIWEEKLY", "SEMIMONTHLY", "MONTHLY"] as const).map((f) => <option key={f} value={f}>{s.freq[f]}</option>)}
          </select>
        </div>
        <fieldset>
          <legend className="label">{t.paymentMethod}</legend>
          <div className="flex flex-wrap gap-4 pt-2 text-sm">
            {(["DIRECT_DEPOSIT", "CHEQUE", "CASH"] as const).map((v) => (
              <label key={v} className="flex items-center gap-2">
                <input type="radio" name="paymentMethod" value={v} checked={method === v} onChange={() => setMethod(v)} className="accent-emerald-700" />
                {t.method[v]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {method !== "DIRECT_DEPOSIT" && <p className="-mt-3 text-xs text-slate-500">{t.methodHelp}</p>}

      {!contractor && (
        <fieldset className="space-y-2">
          <legend className="font-medium">{t.vacationTitle}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["PAID_OUT", "ACCRUED", "TIME_OFF"] as const).map((v) => (
              <label key={v} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm ${vacationMode === v ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}>
                <input type="radio" name="vacationMode" value={v} checked={vacationMode === v} onChange={() => setVacation(v)} className="mt-1 accent-emerald-700" />
                <span><span className="block font-medium">{t.vacationMode[v]}</span><span className="text-xs text-slate-600">{t.vacationModeHelp[v]}</span></span>
              </label>
            ))}
          </div>
          {vacationMode !== "TIME_OFF" && (
            <div className="max-w-xs">
              {field("vacationRate", t.vacationRate, { inputMode: "decimal", placeholder: "4", defaultValue: existing?.vacationRate ? String(Math.round(Number(existing.vacationRate) * 10_000) / 100) : "" })}
              <p className="mt-1 text-xs text-slate-500">{t.vacationRateHelp}</p>
            </div>
          )}
        </fieldset>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          {field("sin", contractor ? t.sinOptional : t.sinLabel, {
            required: !contractor && !existing?.sinLast4, inputMode: "numeric", autoComplete: "off", placeholder: "123 456 782",
          })}
          <p className="mt-1 text-xs text-slate-500">{existing?.sinLast4 ? t.keepSin.replace("{last4}", existing.sinLast4) : t.sinHelp}</p>
        </div>
        {contractor && field("businessNumber", t.businessNumber, { maxLength: 30, defaultValue: existing?.businessNumber ?? "", placeholder: "123456789RT0001" })}
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t.bankTitle}</legend>
        <div className="grid grid-cols-3 gap-3">
          {field("bankInstitution", s.institution, { required: method === "DIRECT_DEPOSIT" && !hasBank, inputMode: "numeric", maxLength: 3 })}
          {field("bankTransit", s.transit, { required: method === "DIRECT_DEPOSIT" && !hasBank, inputMode: "numeric", maxLength: 5 })}
          {field("bankAccount", s.account, { required: method === "DIRECT_DEPOSIT" && !hasBank, inputMode: "numeric", maxLength: 12, autoComplete: "off" })}
        </div>
        <p className="text-xs text-slate-500">
          {hasBank ? `${existing!.bankInstitution}-${existing!.bankTransit} ••••${existing!.bankAccountLast4}. ${t.keepBank.replace("{last4}", existing!.bankAccountLast4!)} ` : ""}
          {method !== "DIRECT_DEPOSIT" ? t.bankOptional : ""}
        </p>
        <p className="text-xs text-amber-800">{dict.common.demoTip}: {t.demo}</p>
      </fieldset>

      {!contractor && (
        <fieldset className="space-y-2">
          <legend className="font-medium">{t.td1Title}</legend>
          <p className="text-xs text-slate-500">{t.td1Help}</p>
          <div className="grid grid-cols-3 gap-3">
            {field("td1FederalClaim", t.td1Federal, { inputMode: "decimal", defaultValue: existing?.td1FederalClaim ?? "" })}
            {field("td1OntarioClaim", t.td1Ontario, { inputMode: "decimal", defaultValue: existing?.td1OntarioClaim ?? "" })}
            {field("additionalTax", t.additionalTax, { inputMode: "decimal", defaultValue: existing && existing.additionalTax !== "0" ? existing.additionalTax ?? "" : "" })}
          </div>
        </fieldset>
      )}
    </>
  );
}
