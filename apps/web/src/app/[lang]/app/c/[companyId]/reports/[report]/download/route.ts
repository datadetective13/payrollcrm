import { recordReportExport } from "@payroll/service";
import { can, companyContext } from "@/lib/company";
import { date } from "@/lib/format";
import { csvResponse, pdfResponse } from "@/lib/pdf-response";
import { renderReportPdf } from "@/lib/report-pdf";
import { buildReport, isReportKey, reportCsv } from "@/lib/reports";
import { fmt, getDictionaryFor } from "../../../../../../dictionaries";

/** A report as CSV (?format=csv) or PDF (?format=pdf), with the same filters as its page. */
export async function GET(req: Request, { params }: RouteContext<"/[lang]/app/c/[companyId]/reports/[report]/download">) {
  const { lang, companyId, report } = await params;
  const format = new URL(req.url).searchParams.get("format");
  if (!isReportKey(report) || (format !== "csv" && format !== "pdf")) return new Response("Not found", { status: 404 });
  const dict = await getDictionaryFor(lang);
  const { ctx, company, membership } = await companyContext(lang, companyId);
  if (!can(membership.role, "export")) {
    return new Response(dict.company.reports.downloadForbidden, { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const query = Object.fromEntries(new URL(req.url).searchParams);
  const r = await buildReport(report, ctx, company, query, dict, lang);
  await recordReportExport(ctx, report, format, r.query);
  if (format === "csv") return csvResponse(reportCsv(r), `${r.fileName}.csv`);
  const t = dict.company.reports;
  const pdf = await renderReportPdf(r, lang, { app: dict.meta.title, generated: fmt(t.generated, { date: date(lang, new Date()) }), page: t.page, amountsCad: t.amountsCad });
  return pdfResponse(pdf, `${r.fileName}.pdf`);
}
