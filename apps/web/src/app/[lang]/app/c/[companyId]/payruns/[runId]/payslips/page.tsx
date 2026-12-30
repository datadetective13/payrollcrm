import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPayRun, getPayRunPayslips } from "@payroll/service";
import { companyContext } from "@/lib/company";
import { date } from "@/lib/format";
import { fmt, getDictionary } from "../../../../../../dictionaries";
import { Loading } from "../../../loading-text";
import { PayslipDocument } from "../payslip-document";
import { DownloadIcon } from "@/components/icons";
import { PrintButton } from "../stubs/[stubId]/print-button";

type Props = PageProps<"/[lang]/app/c/[companyId]/payruns/[runId]/payslips">;

/** Every payslip on a pay run, one per printed page: "Save as PDF" gives a single file. */
export default function PayslipsPage({ params }: Props) {
  return <Suspense fallback={<Loading />}><Payslips params={params} /></Suspense>;
}

async function Payslips({ params }: { params: Props["params"] }) {
  const { lang, companyId, runId } = await params;
  const dict = await getDictionary();
  const t = dict.company.stub;
  const { ctx, company } = await companyContext(lang, companyId);
  const [run, slips] = await Promise.all([getPayRun(ctx, runId), getPayRunPayslips(ctx, runId)]);
  if (!run || !slips) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="space-y-3 no-print">
        <Link href={`/${lang}/app/c/${companyId}/payruns/${runId}`} className="text-sm text-slate-500 hover:text-slate-800">← {dict.company.payRuns.payDate}: {date(lang, run.payDate)}</Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="page-title">{fmt(t.combinedTitle, { date: date(lang, run.payDate) })}</h1>
            <p className="muted mt-1">{fmt(t.combinedHelp, { n: String(slips.length) })}</p>
          </div>
          <div className="flex gap-2">
            <PrintButton label={t.printAll} />
            <a href={`/${lang}/app/c/${companyId}/payruns/${runId}/payslips/pdf`} className="btn-primary gap-2" download><DownloadIcon className="h-4 w-4" />{dict.company.payslip.downloadAll}</a>
          </div>
        </div>
      </div>
      {slips.map((slip) => (
        <PayslipDocument key={slip.stub.id} lang={lang} dict={dict} company={company} slip={slip} className="break-after-page print:break-inside-avoid" />
      ))}
    </div>
  );
}
