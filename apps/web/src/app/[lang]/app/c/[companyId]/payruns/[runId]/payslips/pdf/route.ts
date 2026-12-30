import { getPayRun, getPayRunPayslips } from "@payroll/service";
import { companyContext } from "@/lib/company";
import { pdfResponse } from "@/lib/pdf-response";
import { payslipModel } from "@/lib/payslip";
import { renderPayslipsPdf } from "@/lib/payslip-pdf";
import { getDictionaryFor } from "../../../../../../../dictionaries";

/** Every payslip on a pay run in one PDF, a page each. */
export async function GET(_req: Request, { params }: RouteContext<"/[lang]/app/c/[companyId]/payruns/[runId]/payslips/pdf">) {
  const { lang, companyId, runId } = await params;
  const dict = await getDictionaryFor(lang);
  const { ctx, company } = await companyContext(lang, companyId);
  const [run, slips] = await Promise.all([getPayRun(ctx, runId), getPayRunPayslips(ctx, runId)]);
  if (!run || !slips || slips.length === 0) return new Response("Not found", { status: 404 });
  const models = slips.map((slip) => payslipModel(slip, company, dict, lang));
  const day = run.payDate.toISOString().slice(0, 10);
  const pdf = await renderPayslipsPdf(models, {
    app: dict.meta.title, vacationTitle: dict.company.payslip.vacationTitle, inWords: dict.company.payslip.inWords, title: `${dict.company.payslip.title} · ${day}`,
  });
  return pdfResponse(pdf, `payslips-${day}.pdf`);
}
