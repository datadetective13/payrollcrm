import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { companyContext, ROLES } from "@/lib/company";
import { getDictionary } from "../../../../../dictionaries";
import { addEmployee } from "../../actions";
import { Loading } from "../../loading-text";
import { PayFields } from "./pay-fields";

export default function NewEmployeePage({ params }: PageProps<"/[lang]/app/c/[companyId]/employees/new">) {
  return <Suspense fallback={<Loading />}><NewEmployee params={params} /></Suspense>;
}

async function NewEmployee({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/employees/new">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.employees;
  await companyContext(lang, companyId, ROLES.manage);
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} className="field" {...props} /></div>
  );
  return (
    <ActionForm action={addEmployee} submitLabel={t.create} pendingLabel={dict.company.common.saving} className="card max-w-2xl space-y-5">
      <h2 className="text-xl font-semibold">{t.newTitle}</h2>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <div className="grid grid-cols-2 gap-3">
        {field("firstName", t.firstName, { required: true, autoComplete: "off" })}
        {field("lastName", t.lastName, { required: true, autoComplete: "off" })}
        {field("email", t.email, { type: "email", autoComplete: "off" })}
        {field("startDate", t.startDate, { type: "date", required: true })}
      </div>
      <PayFields t={{ payType: t.payType, salary: t.salary, hourly: t.hourly, annualSalary: t.annualSalary, hourlyRate: t.hourlyRate, defaultHours: t.defaultHours }} />
      <div>
        {field("sin", t.sinLabel, { required: true, inputMode: "numeric", autoComplete: "off", placeholder: "123 456 782" })}
        <p className="mt-1 text-xs text-slate-500">{t.sinHelp}</p>
      </div>
      <fieldset className="space-y-2">
        <legend className="font-medium">{t.bankTitle}</legend>
        <div className="grid grid-cols-3 gap-3">
          {field("bankInstitution", dict.company.settings.institution, { required: true, inputMode: "numeric", maxLength: 3 })}
          {field("bankTransit", dict.company.settings.transit, { required: true, inputMode: "numeric", maxLength: 5 })}
          {field("bankAccount", dict.company.settings.account, { required: true, inputMode: "numeric", maxLength: 12, autoComplete: "off" })}
        </div>
        <p className="text-xs text-amber-800">{dict.company.common.demoTip}: {t.demo}</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-medium">{t.td1Title}</legend>
        <p className="text-xs text-slate-500">{t.td1Help}</p>
        <div className="grid grid-cols-3 gap-3">
          {field("td1FederalClaim", t.td1Federal, { inputMode: "decimal" })}
          {field("td1OntarioClaim", t.td1Ontario, { inputMode: "decimal" })}
          {field("additionalTax", t.additionalTax, { inputMode: "decimal" })}
        </div>
      </fieldset>
    </ActionForm>
  );
}
