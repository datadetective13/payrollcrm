import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertIcon, DownloadIcon } from "@/components/icons";
import { can, companyContext } from "@/lib/company";
import { date } from "@/lib/format";
import { alignRight, buildReport, cellText, isReportKey, type Report } from "@/lib/reports";
import { getDictionary, type Dictionary } from "../../../../../dictionaries";
import { Loading } from "../../loading-text";

type Props = PageProps<"/[lang]/app/c/[companyId]/reports/[report]">;

export default function ReportPage({ params, searchParams }: Props) {
  return <Suspense fallback={<Loading />}><ReportView params={params} searchParams={searchParams} /></Suspense>;
}

async function ReportView({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, companyId, report } = await params;
  if (!isReportKey(report)) notFound();
  const dict = await getDictionary();
  const t = dict.company.reports;
  const { ctx, company, membership } = await companyContext(lang, companyId);
  const r = await buildReport(report, ctx, company, await searchParams, dict, lang);
  const base = `/${lang}/app/c/${companyId}/reports`;
  const download = (format: string) => `${base}/${report}/download?${new URLSearchParams({ ...r.query, format })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href={base} className="text-sm text-slate-500 hover:text-slate-800">← {t.back}</Link>
          <h1 className="page-title mt-1">{r.title}</h1>
          <p className="muted mt-1">{t.cards[report].help}</p>
        </div>
        {!r.error && !can(membership.role, "export") && <p className="max-w-xs text-sm text-slate-500">{t.downloadOwnersOnly}</p>}
        {!r.error && can(membership.role, "export") && (
          <div className="flex flex-wrap gap-2">
            <a href={download("csv")} className="btn-secondary gap-2" download><DownloadIcon className="h-4 w-4" />{t.downloadCsv}</a>
            <a href={download("pdf")} className="btn-primary gap-2" download><DownloadIcon className="h-4 w-4" />{t.downloadPdf}</a>
          </div>
        )}
      </div>

      <Filters r={r} dict={dict} lang={lang} />

      {r.alert && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p>{r.alert.text} <Link href={r.alert.href} className="font-medium underline">{r.alert.link}</Link></p>
        </div>
      )}

      <section className="card space-y-4">
        <div className="space-y-1">
          {r.lines.map((l) => <p key={l} className="text-sm text-slate-700">{l}</p>)}
          {r.notes.filter((n) => !r.alert || !n.startsWith(r.alert.text)).map((n) => <p key={n} className="text-sm text-slate-500">{n}</p>)}
        </div>
        {r.error ? <p className="text-sm text-slate-500">{r.error}</p> : r.tables.map((tb, i) => (
          <div key={i} className="space-y-2">
            {tb.title && <h2 className="font-semibold">{tb.title}</h2>}
            {tb.rows.length === 0 ? <p className="text-sm text-slate-500">{dict.company.common.none}</p> : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full whitespace-nowrap text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>{tb.columns.map((c) => <th key={c.label} className={`px-3 py-2 font-medium ${alignRight(c.kind) ? "text-right" : ""}`}>{c.label}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tb.rows.map((row, ri) => (
                      <tr key={ri}>{row.map((v, ci) => (
                        <td key={ci} className={`px-3 py-2 ${alignRight(tb.columns[ci]!.kind) ? "text-right tabular-nums" : ""} ${ci === 0 ? "font-medium" : ""}`}>{cellText(tb.columns[ci]!.kind, v, lang) || "—"}</td>
                      ))}</tr>
                    ))}
                  </tbody>
                  {tb.total && (
                    <tfoot className="border-t-2 border-slate-200 bg-amber-50 font-semibold">
                      <tr>{tb.total.map((v, ci) => (
                        <td key={ci} className={`px-3 py-2 ${alignRight(tb.columns[ci]!.kind) ? "text-right tabular-nums" : ""}`}>{ci === 0 ? v : cellText(tb.columns[ci]!.kind, v, lang)}</td>
                      ))}</tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}

/** GET forms: the filters live in the URL, so a report can be bookmarked or shared with a colleague. */
function Filters({ r, dict, lang }: { r: Report; dict: Dictionary; lang: string }) {
  const t = dict.company.reports;
  const f = r.filters;
  const view = <button className="btn-secondary">{dict.company.common.view}</button>;
  if (r.key !== "register") {
    return (
      <form className="flex flex-wrap items-end gap-2">
        <div><label className="label" htmlFor="year">{t.year}</label>
          <select id="year" name="year" defaultValue={f.year} className="field">{r.options.years.map((y) => <option key={y}>{y}</option>)}</select></div>
        {view}
      </form>
    );
  }
  const tab = (mode: "run" | "range", label: string) => (
    <Link href={`?mode=${mode}`} aria-current={f.mode === mode ? "page" : undefined}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium ${f.mode === mode ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100"}`}>{label}</Link>
  );
  return (
    <div className="space-y-3">
      <nav className="flex gap-1">{tab("run", t.byRun)}{tab("range", t.byRange)}</nav>
      {f.mode === "run" ? (
        r.options.runs.length > 0 && (
          <form className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="mode" value="run" />
            <div><label className="label" htmlFor="run">{t.payRun}</label>
              <select id="run" name="run" defaultValue={f.run} className="field">
                {r.options.runs.map((run) => (
                  <option key={run.id} value={run.id}>
                    {date(lang, run.payDate)} · {dict.company.settings.freq[run.frequency]} · {dict.company.payRuns.status[run.status]}
                  </option>
                ))}
              </select></div>
            {view}
          </form>
        )
      ) : (
        <form className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="mode" value="range" />
          <div><label className="label" htmlFor="from">{t.from}</label><input id="from" name="from" type="date" defaultValue={f.from} className="field" required /></div>
          <div><label className="label" htmlFor="to">{t.to}</label><input id="to" name="to" type="date" defaultValue={f.to} className="field" required /></div>
          {r.options.frequencies.length > 1 && (
            <div><label className="label" htmlFor="schedule">{t.schedule}</label>
              <select id="schedule" name="schedule" defaultValue={f.schedule} className="field">
                <option value="">{t.allSchedules}</option>
                {r.options.frequencies.map((fr) => <option key={fr} value={fr}>{dict.company.settings.freq[fr]}</option>)}
              </select></div>
          )}
          {view}
        </form>
      )}
    </div>
  );
}
