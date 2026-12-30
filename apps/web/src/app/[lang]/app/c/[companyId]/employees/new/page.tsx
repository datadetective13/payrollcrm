import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { companyContext, ROLES } from "@/lib/company";
import { getDictionary } from "../../../../../dictionaries";
import { addEmployee } from "../../actions";
import { Loading } from "../../loading-text";
import { WorkerFields } from "../worker-fields";

export default function NewEmployeePage({ params }: PageProps<"/[lang]/app/c/[companyId]/employees/new">) {
  return <Suspense fallback={<Loading />}><NewEmployee params={params} /></Suspense>;
}

async function NewEmployee({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/employees/new">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.employees;
  const { company } = await companyContext(lang, companyId, ROLES.manage);
  return (
    <ActionForm action={addEmployee} submitLabel={t.create} pendingLabel={dict.company.common.saving} className="card max-w-2xl space-y-5">
      <h1 className="page-title">{t.newTitle}</h1>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={companyId} />
      <WorkerFields dict={dict.company} provinces={dict.provinces} companyFrequency={company.payFrequency} />
    </ActionForm>
  );
}
