import "server-only";
import type { Company, PayFrequency } from "@payroll/db";
import {
  contractorPayments, PAY_FREQUENCIES, payPeriodRegister, payrollRegister, remittanceSummary, reportPayRuns, reportYears,
  type ServiceContext,
} from "@payroll/service";
import { Money } from "@payroll/payroll-engine";
import { fmt, type Dictionary } from "@/app/[lang]/dictionaries";
import { date, isoDate } from "./format";
import type { Cell, ReportColumn, ReportTable } from "./report-format";

export { alignRight, cellText, reportCsv } from "./report-format";
export type { Cell, ColumnKind, ReportColumn, ReportTable } from "./report-format";

export const REPORT_KEYS = ["register", "annual", "remittances", "contractors"] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];
export const isReportKey = (k: string): k is ReportKey => (REPORT_KEYS as readonly string[]).includes(k);

type Run = Awaited<ReturnType<typeof reportPayRuns>>[number];

/** One report, ready to show on screen, as CSV or as PDF. */
export type Report = {
  key: ReportKey;
  title: string;
  company: string;
  /** what the report covers, one line each */
  lines: string[];
  notes: string[];
  /** a problem with the filters (shown instead of tables) */
  error?: string;
  tables: ReportTable[];
  /** the filters that produced it, for download links */
  query: Record<string, string>;
  fileName: string;
  options: { runs: Run[]; years: number[]; frequencies: PayFrequency[] };
  filters: { mode: "run" | "range"; run?: string; from: string; to: string; schedule: string; year: number };
};

export type Query = Record<string, string | string[] | undefined>;
const one = (q: Query, k: string) => {
  const v = q[k];
  return typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
};
const validDay = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : undefined);
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const amt = (x: { toFixed2(): string }) => x.toFixed2();
const zero = () => Money.zero();

export async function buildReport(
  key: ReportKey, ctx: ServiceContext, company: Company, q: Query, dict: Dictionary, lang: string, today = new Date(),
): Promise<Report> {
  const t = dict.company.reports;
  const freq = dict.company.settings.freq;
  const [runs, years] = await Promise.all([reportPayRuns(ctx), reportYears(ctx, today)]);
  const frequencies = PAY_FREQUENCIES.filter((f) => runs.some((r) => r.frequency === f));
  const year = years.includes(Number(one(q, "year"))) ? Number(one(q, "year")) : today.getUTCFullYear();
  const mode = one(q, "mode") === "range" ? "range" : "run";
  const from = validDay(one(q, "from")) ?? `${today.getUTCFullYear()}-01-01`;
  const to = validDay(one(q, "to")) ?? isoDate(today);
  const schedule = frequencies.find((f) => f === one(q, "schedule")) ?? "";
  const base = {
    key, title: t.cards[key].title, company: company.legalName, lines: [] as string[], notes: [] as string[], tables: [] as ReportTable[],
    options: { runs, years, frequencies },
  };
  const filters = { mode, from, to, schedule, year } as Report["filters"];

  if (key === "register") {
    const regCols = (cpp2: boolean): ReportColumn[] => [
      { label: t.name, kind: "text" }, { label: t.type, kind: "text" }, { label: t.pays, kind: "count" }, { label: t.hours, kind: "hours" },
      { label: t.regular, kind: "money" }, { label: t.vacation, kind: "money" }, { label: t.bonus, kind: "money" }, { label: t.gross, kind: "money" },
      { label: t.cpp, kind: "money" }, ...(cpp2 ? [{ label: t.cpp2, kind: "money" as const }] : []), { label: t.ei, kind: "money" },
      { label: t.federalTax, kind: "money" }, { label: t.provincialTax, kind: "money" }, { label: t.deductions, kind: "money" },
      { label: t.net, kind: "money" }, { label: t.employerCpp, kind: "money" }, { label: t.employerEi, kind: "money" }, { label: t.cost, kind: "money" },
    ];
    type Amounts = NonNullable<Awaited<ReturnType<typeof payPeriodRegister>>>["totals"];
    const amounts = (r: Omit<Amounts, "pays" | "hours">, cpp2: boolean): Cell[] => [
      amt(r.regular), amt(r.vacation), amt(r.bonus), amt(r.gross), amt(r.cpp), ...(cpp2 ? [amt(r.cpp2)] : []), amt(r.ei),
      amt(r.federalTax), amt(r.provincialTax), amt(r.deductions), amt(r.net), amt(r.employerCpp), amt(r.employerEi), amt(r.cost),
    ];

    let reg: Awaited<ReturnType<typeof payPeriodRegister>> = null;
    let query: Record<string, string>;
    let fileName: string;
    if (mode === "run") {
      const run = runs.find((r) => r.id === one(q, "run")) ?? runs.find((r) => r.status !== "DRAFT") ?? runs[0];
      filters.run = run?.id;
      query = { mode, ...(run ? { run: run.id } : {}) };
      fileName = `payroll-register-${run ? isoDate(run.payDate) : "none"}`;
      if (!run) return { ...base, error: t.noRuns, query, fileName, filters };
      reg = await payPeriodRegister(ctx, { runId: run.id });
      base.lines.push(
        `${t.payDate}: ${date(lang, run.payDate)} · ${freq[run.frequency]} · ${dict.company.payRuns.status[run.status]}`,
        `${t.period}: ${date(lang, run.periodStart)} – ${date(lang, run.periodEnd)}`,
      );
      if (run.status === "DRAFT") base.notes.push(t.draftNote);
    } else {
      query = { mode, from, to, ...(schedule ? { schedule } : {}) };
      fileName = `payroll-register-${from}-to-${to}`;
      if (from > to) return { ...base, error: t.rangeInvalid, query, fileName, filters };
      reg = await payPeriodRegister(ctx, { from: day(from), to: day(to), ...(schedule ? { frequency: schedule } : {}) });
      base.lines.push(fmt(t.rangeNote, { from: date(lang, from), to: date(lang, to) }), `${t.schedule}: ${schedule ? freq[schedule] : t.allSchedules}`);
    }
    if (!reg) return { ...base, error: t.noRuns, query, fileName, filters };

    const cpp2 = !reg.totals.cpp2.isZero();
    base.tables.push({
      ...(mode === "range" ? { title: t.peopleTable } : {}),
      columns: regCols(cpp2),
      rows: reg.rows.map((r) => [r.employeeName, t.worker[r.workerType], String(r.pays), r.hours ? amt(r.hours) : null, ...amounts(r, cpp2)]),
      total: [dict.company.common.total, null, String(reg.totals.pays), reg.totals.hours ? amt(reg.totals.hours) : null, ...amounts(reg.totals, cpp2)],
    });
    if (mode === "range") {
      base.tables.push({
        title: t.runsIncluded,
        columns: [
          { label: t.payDate, kind: "date" }, { label: t.periodStart, kind: "date" }, { label: t.periodEnd, kind: "date" }, { label: t.schedule, kind: "text" }, { label: t.people, kind: "count" },
          { label: t.gross, kind: "money" }, { label: t.net, kind: "money" }, { label: t.remittance, kind: "money" }, { label: t.cost, kind: "money" },
        ],
        rows: reg.runs.map((r) => [
          isoDate(r.payDate), isoDate(r.periodStart), isoDate(r.periodEnd), freq[r.frequency], String(r.people),
          amt(r.gross), amt(r.net), amt(r.remittance), amt(r.cost),
        ]),
        total: [dict.company.common.total, null, null, null, String(reg.totals.pays), amt(reg.totals.gross), amt(reg.totals.net),
          amt(reg.runs.reduce((a, r) => a.plus(r.remittance), zero())), amt(reg.totals.cost)],
      });
    }
    return { ...base, query, fileName, filters };
  }

  const query = { year: String(year) };
  base.lines.push(`${t.year}: ${year}`);

  if (key === "annual") {
    const rows = await payrollRegister(ctx, year);
    const sum = (k: "gross" | "cpp" | "cpp2" | "ei" | "tax" | "net") => amt(rows.reduce((a, r) => a.plus(r[k]), zero()));
    base.notes.push(t.registerHelp);
    base.tables.push({
      columns: [
        { label: t.name, kind: "text" }, { label: t.pays, kind: "count" }, { label: t.gross, kind: "money" }, { label: t.cpp, kind: "money" },
        { label: t.cpp2, kind: "money" }, { label: t.ei, kind: "money" }, { label: t.incomeTax, kind: "money" }, { label: t.net, kind: "money" },
      ],
      rows: rows.map((r) => [r.employeeName, String(r.pays), amt(r.gross), amt(r.cpp), amt(r.cpp2), amt(r.ei), amt(r.tax), amt(r.net)]),
      total: [dict.company.common.total, String(rows.reduce((a, r) => a + r.pays, 0)), sum("gross"), sum("cpp"), sum("cpp2"), sum("ei"), sum("tax"), sum("net")],
    });
    return { ...base, query, fileName: `annual-register-${year}`, filters };
  }

  if (key === "remittances") {
    const rows = await remittanceSummary(ctx, year);
    if (company.craPayrollAccount) base.lines.push(`${t.craAccount}: ${company.craPayrollAccount}`);
    base.notes.push(t.remittancesHelp);
    base.tables.push({
      columns: [
        { label: t.month, kind: "month" }, { label: t.grossPayroll, kind: "money" }, { label: t.employeesLast, kind: "count" },
        { label: t.amount, kind: "money" }, { label: t.due, kind: "date" }, { label: t.status, kind: "text" },
      ],
      rows: rows.map((r) => [r.periodMonth, amt(r.grossPayroll), String(r.employeesLastPeriod), amt(r.amount), isoDate(r.dueDate), t.rstatus[r.status as "SCHEDULED" | "PAID"]]),
      total: [dict.company.common.total, amt(rows.reduce((a, r) => a.plus(r.grossPayroll), zero())), null, amt(rows.reduce((a, r) => a.plus(r.amount), zero())), null, null],
    });
    return { ...base, query, fileName: `pd7a-remittances-${year}`, filters };
  }

  const rows = await contractorPayments(ctx, year);
  base.notes.push(t.contractorsHelp);
  base.tables.push({
    columns: [{ label: t.name, kind: "text" }, { label: t.bn, kind: "text" }, { label: t.payments, kind: "count" }, { label: t.totalPaid, kind: "money" }],
    rows: rows.map((c) => [c.name, c.businessNumber, String(c.payments), amt(c.total)]),
    total: [dict.company.common.total, null, String(rows.reduce((a, r) => a + r.payments, 0)), amt(rows.reduce((a, r) => a.plus(r.total), zero()))],
  });
  return { ...base, query, fileName: `contractor-payments-${year}`, filters };
}

