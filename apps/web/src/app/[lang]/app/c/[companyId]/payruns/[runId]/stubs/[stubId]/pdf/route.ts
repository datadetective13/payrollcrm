import { getPayStub } from "@payroll/service";
import { companyContext } from "@/lib/company";
import { pdfResponse } from "@/lib/pdf-response";
import { payslipModel } from "@/lib/payslip";
import { renderPayslipsPdf } from "@/lib/payslip-pdf";
import { getDictionaryFor } from "../../../../../../../../dictionaries";

/** One payslip as a PDF. Same access rules as the page: session, 2FA, membership. */
export async function GET(_req: Request, { params }: RouteContext<"/[lang]/app/c/[companyId]/payruns/[runId]/stubs/[stubId]/pdf">) {
  const { lang, companyId, runId, stubId } = await params;
  const dict = await getDictionaryFor(lang);
  const { ctx, company } = await companyContext(lang, companyId);
  const slip = await getPayStub(ctx, stubId);
  if (!slip || slip.stub.payRunId !== runId) return new Response("Not found", { status: 404 });
  const model = payslipModel(slip, company, dict, lang);
  const pdf = await renderPayslipsPdf([model], {
    app: dict.meta.title, vacationTitle: dict.company.payslip.vacationTitle, inWords: dict.company.payslip.inWords, title: `${model.title} · ${slip.stub.employeeName}`,
  });
  return pdfResponse(pdf, model.fileName);
}
