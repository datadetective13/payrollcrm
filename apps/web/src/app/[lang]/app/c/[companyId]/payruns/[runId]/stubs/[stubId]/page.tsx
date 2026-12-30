import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPayStub } from "@payroll/service";
import { companyContext } from "@/lib/company";
import { date } from "@/lib/format";
import { getDictionary } from "../../../../../../../dictionaries";
import { Loading } from "../../../../loading-text";
import { PayslipDocument } from "../../payslip-document";
import { PrintButton } from "./print-button";

type Props = PageProps<"/[lang]/app/c/[companyId]/payruns/[runId]/stubs/[stubId]">;

export default function StubPage({ params }: Props) {
  return <Suspense fallback={<Loading />}><Stub params={params} /></Suspense>;
}

async function Stub({ params }: { params: Props["params"] }) {
  const { lang, companyId, runId, stubId } = await params;
  const dict = await getDictionary();
  const t = dict.company.stub;
  const p = dict.company.payRuns;
  const { ctx, company } = await companyContext(lang, companyId);
  const data = await getPayStub(ctx, stubId);
  if (!data) notFound();
  const { stub } = data;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between no-print">
        <Link href={`/${lang}/app/c/${companyId}/payruns/${runId}`} className="text-sm text-slate-500 hover:text-slate-800">← {p.payDate}: {date(lang, stub.payRun.payDate)}</Link>
        <PrintButton label={t.print} />
      </div>

      <PayslipDocument lang={lang} dict={dict} company={company} slip={data} />
    </div>
  );
}
