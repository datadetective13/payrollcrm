import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getEmployee } from "@payroll/service";
import { ActionForm } from "@/components/action-form";
import { companyContext, ROLES } from "@/lib/company";
import { isoDate } from "@/lib/format";
import { fmt, getDictionary } from "../../../../../../dictionaries";
import { editEmployee } from "../../../actions";
import { Loading } from "../../../loading-text";
import { WorkerFields, type WorkerDefaults } from "../../worker-fields";

type Props = PageProps<"/[lang]/app/c/[companyId]/employees/[employeeId]/edit">;

export default function EditEmployeePage({ params }: Props) {
  return <Suspense fallback={<Loading />}><EditEmployee params={params} /></Suspense>;
}

async function EditEmployee({ params }: { params: Props["params"] }) {
  const { lang, companyId, employeeId } = await params;
  const dict = await getDictionary();
  const t = dict.company.employees;
  const { ctx, company } = await companyContext(lang, companyId, ROLES.manage);
  const data = await getEmployee(ctx, employeeId);
  if (!data) notFound();
  const e = data.employee;
  const s = (v: { toString(): string } | null) => (v === null ? null : v.toString());
  const existing: WorkerDefaults = {
    workerType: e.workerType, firstName: e.firstName, lastName: e.lastName, email: e.email,
    startDate: isoDate(e.startDate), endDate: e.endDate ? isoDate(e.endDate) : null,
    payType: e.payType, payRate: e.payRate.toString(), defaultHours: s(e.defaultHours),
    payFrequency: e.payFrequency, paymentMethod: e.paymentMethod, businessNumber: e.businessNumber,
    sinLast4: e.sinLast4, bankInstitution: e.bankInstitution, bankTransit: e.bankTransit, bankAccountLast4: e.bankAccountLast4,
    td1FederalClaim: s(e.td1FederalClaim), td1OntarioClaim: s(e.td1OntarioClaim), additionalTax: s(e.additionalTax),
    occupation: e.occupation, addressLine1: e.addressLine1, addressLine2: e.addressLine2, city: e.city,
    addressProvince: e.addressProvince, postalCode: e.postalCode, vacationMode: e.vacationMode, vacationRate: s(e.vacationRate),
    typeLocked: !data.canDelete,
  };
  const name = `${e.firstName} ${e.lastName}`;
  return (
    <div className="max-w-2xl space-y-4">
      <Link href={`/${lang}/app/c/${companyId}/employees/${employeeId}`} className="text-sm text-slate-500 hover:text-slate-800">← {name}</Link>
      <ActionForm action={editEmployee} submitLabel={t.saveChanges} pendingLabel={dict.company.common.saving} className="card space-y-5">
        <h1 className="page-title">{fmt(t.editTitle, { name })}</h1>
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="companyId" value={companyId} />
        <input type="hidden" name="employeeId" value={employeeId} />
        <WorkerFields dict={dict.company} provinces={dict.provinces} companyFrequency={company.payFrequency} existing={existing} />
      </ActionForm>
    </div>
  );
}
