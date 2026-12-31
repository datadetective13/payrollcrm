import "server-only";
import type { Company, PayFrequency } from "@payroll/db";
import {
  contractorPayments, PAY_FREQUENCIES, payPeriodRegister, payrollRegister, remittanceSummary, reportPayRuns, reportYears,
  employerCostSummary, vacationLiability, yearEndSlips, type ServiceContext,
} from "@payroll/service";
import { Money } from "@payroll/payroll-engine";
import { fmt, type Dictionary } from "@/app/[lang]/dictionaries";
import { date, isoDate, money } from "./format";
import type { Cell, ReportColumn, ReportTable } from "./report-format";

export { alignRight, cellText, reportCsv } from "./report-format";
export type { Cell, ColumnKind, ReportColumn, ReportTable } from "./report-format";

export const REPORT_KEYS = ["register", "annual", "cost", "vacation", "yearend", "remittances", "contractors"] as const;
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
  /** something to fix before using the report, with where to fix it (on screen; it's also in `notes`) */
  alert?: { text: string; link: string; href: string };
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
  /** "Year: 2026"; in French "Année : 2026". */
  const kv = (label: string, value: string) => (lang === "fr" ? `${label} : ${value}` : `${label}: ${value}`);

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
        kv(t.payDate, `${date(lang, run.payDate)} · ${freq[run.frequency]} · ${dict.company.payRuns.status[run.status]}`),
        kv(t.period, `${date(lang, run.periodStart)} – ${date(lang, run.periodEnd)}`),
      );
      if (run.status === "DRAFT") base.notes.push(t.draftNote);
    } else {
      query = { mode, from, to, ...(schedule ? { schedule } : {}) };
      fileName = `payroll-register-${from}-to-${to}`;
      if (from > to) return { ...base, error: t.rangeInvalid, query, fileName, filters };
      reg = await payPeriodRegister(ctx, { from: day(from), to: day(to), ...(schedule ? { frequency: schedule } : {}) });
      base.lines.push(fmt(t.rangeNote, { from: date(lang, from), to: date(lang, to) }), kv(t.schedule, `${schedule ? freq[schedule] : t.allSchedules}`));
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
  base.lines.push(kv(t.year, `${year}`));

  if (key === "cost") {
    const tc = t.costSummary;
    const c = await employerCostSummary(ctx, year);
    const amounts = (r: { gross: Money; employerCpp: Money; employerEi: Money; cost: Money }): Cell[] => [amt(r.gross), amt(r.employerCpp), amt(r.employerEi), amt(r.cost)];
    const money4: ReportColumn[] = [
      { label: t.gross, kind: "money" }, { label: t.employerCpp, kind: "money" }, { label: t.employerEi, kind: "money" }, { label: t.cost, kind: "money" },
    ];
    base.lines.push(fmt(tc.total, { amount: money(lang, c.totals.cost.toFixed2()) }));
    if (c.totals.gross.gt(0)) {
      // Display only: the share as a percentage of gross pay.
      const share = Number(c.totals.employerCpp.plus(c.totals.employerEi).dividedBy(c.totals.gross).toString());
      const pct = new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(share);
      base.lines.push(fmt(tc.share, { pct }));
    }
    base.notes.push(tc.notIncluded);
    if (c.people.some((p) => p.workerType === "CONTRACTOR")) base.notes.push(tc.contractors);
    base.tables.push({
      title: tc.byMonth,
      columns: [{ label: t.month, kind: "month" }, { label: tc.payRuns, kind: "count" }, { label: t.people, kind: "count" }, ...money4],
      rows: c.months.map((r) => [r.month, String(r.payRuns), String(r.people), ...amounts(r)]),
      total: [dict.company.common.total, String(c.totals.payRuns), String(c.totals.people), ...amounts(c.totals)],
    });
    base.tables.push({
      title: tc.byPerson,
      columns: [{ label: t.name, kind: "text" }, { label: t.type, kind: "text" }, { label: t.pays, kind: "count" }, ...money4],
      rows: c.people.map((p) => [p.name, t.worker[p.workerType], String(p.pays), ...amounts(p)]),
      total: [dict.company.common.total, null, String(c.people.reduce((a, p) => a + p.pays, 0)), ...amounts(c.totals)],
    });
    return { ...base, query, fileName: `employer-cost-${year}`, filters };
  }

  if (key === "vacation") {
    const vl = t.vl;
    const v = await vacationLiability(ctx, year);
    const pct = (rate: string | null) => (rate ? new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { style: "percent", maximumFractionDigits: 2 }).format(Number(rate)) : null);
    const status = (r: (typeof v.rows)[number]) => (r.active ? vl.active : r.endDate ? fmt(vl.left, { date: date(lang, r.endDate) }) : vl.inactive);
    base.lines.push(fmt(vl.total, { year: String(year), amount: money(lang, v.totals.closing.toFixed2()) }));
    base.notes.push(vl.counts, vl.scope);
    if (v.rows.length === 0) base.notes.push(vl.none);
    if (v.rows.some((r) => r.rate === null)) base.notes.push(vl.switched);
    let alert: Report["alert"];
    const left = v.rows.filter((r) => r.leftOwed);
    if (left.length) {
      const text = fmt(vl.leftOwed, { names: left.map((r) => r.name).join("; ") });
      base.notes.push(text);
      alert = { text, link: vl.leftLink, href: `/${lang}/app/c/${company.id}/payruns/new` };
    }
    const amounts = (r: { opening: Money; accrued: Money; taken: Money; closing: Money }): Cell[] => [amt(r.opening), amt(r.accrued), amt(r.taken), amt(r.closing)];
    base.tables.push({
      columns: [
        { label: t.name, kind: "text" }, { label: t.status, kind: "text" }, { label: vl.rate, kind: "text", width: 0.6 }, { label: t.pays, kind: "count" },
        { label: vl.opening, kind: "money" }, { label: vl.banked, kind: "money" }, { label: vl.paidOut, kind: "money" }, { label: vl.owed, kind: "money" },
      ],
      rows: v.rows.map((r) => [r.name, status(r), pct(r.rate), String(r.pays), ...amounts(r)]),
      total: [dict.company.common.total, null, null, String(v.rows.reduce((a, r) => a + r.pays, 0)), ...amounts(v.totals)],
    });
    return { ...base, query, fileName: `vacation-pay-owed-${year}`, filters, ...(alert ? { alert } : {}) };
  }

  if (key === "yearend") {
    const ye = t.ye;
    const y = await yearEndSlips(ctx, year);
    const fileName = `t4-t4a-${year}`;
    if (!y) return { ...base, error: fmt(ye.unsupported, { year: String(year) }), query, fileName, filters };
    const sin = (last4: string | null) => (last4 ? `•••-••${last4.slice(0, 1)}-${last4.slice(1)}` : null);
    const sum = y.t4Summary;
    if (company.craPayrollAccount) base.lines.push(kv(ye.account, `${company.craPayrollAccount}`));
    base.lines.push(fmt(ye.deadline, { date: date(lang, y.deadline) }), fmt(ye.slipCount, { n: String(sum.slips) }));
    base.notes.push(
      ye.notes.prep, fmt(ye.notes.boxes, { province: company.province }), ye.notes.sin,
      fmt(ye.notes.caps, { year: String(year), mie: money(lang, y.maximums.insurable.toFixed2()), yampe: money(lang, y.maximums.pensionable.toFixed2()) }),
    );
    if (!sum.scheduled.isZero()) base.notes.push(fmt(ye.notes.scheduled, { amount: money(lang, sum.scheduled.toFixed2()) }));
    const box45 = y.box45 ? String(y.box45) : null;
    let alert: Report["alert"];
    if (box45) {
      base.notes.push(fmt(ye.notes.box45, { code: box45, label: dict.company.settings.dental.codes[box45 as "1"].toLowerCase() }));
    } else {
      base.notes.push(`${ye.notes.box45Missing} ${ye.notes.box45Link}.`);
      alert = { text: ye.notes.box45Missing, link: ye.notes.box45Link, href: `/${lang}/app/c/${company.id}/settings#year-end` };
    }

    const summaryCols: ReportColumn[] = [{ label: ye.line, kind: "text", width: 0.5 }, { label: ye.description, kind: "text", width: 4 }, { label: ye.amount, kind: "money", width: 1.2 }];
    const line = (n: keyof typeof ye.lines, v: { toFixed2(): string }): Cell[] => [n, ye.lines[n], amt(v)];
    const diff = sum.difference;
    base.tables.push({
      title: ye.t4Summary,
      columns: summaryCols,
      rows: [
        line("14", sum.box14), line("16", sum.box16), line("16A", sum.box16A), line("27", sum.box27), line("27A", sum.box27A),
        line("18", sum.box18), line("19", sum.box19), line("22", sum.box22), line("80", sum.line80), line("82", sum.line82),
        // Line 86 when more was owed than remitted, 84 when CRA got too much; normally zero.
        diff.isZero() ? ["", ye.lines.diff, amt(diff)] : diff.gt(0) ? line("86", diff) : line("84", diff.times(-1)),
      ],
    });
    base.tables.push({
      title: ye.t4Slips,
      columns: [
        { label: t.name, kind: "text" }, { label: ye.boxes.sin, kind: "text" }, { label: ye.boxes["14"], kind: "money" }, { label: ye.boxes["16"], kind: "money" },
        { label: ye.boxes["16A"], kind: "money" }, { label: ye.boxes["18"], kind: "money" }, { label: ye.boxes["22"], kind: "money" },
        { label: ye.boxes["24"], kind: "money" }, { label: ye.boxes["26"], kind: "money" }, { label: ye.boxes["28"], kind: "text" },
        { label: ye.boxes["45"], kind: "text", width: 0.6 },
      ],
      rows: y.t4.map((r) => [
        r.name, sin(r.sinLast4), amt(r.box14), amt(r.box16), amt(r.box16A), amt(r.box18), amt(r.box22),
        r.box24 ? amt(r.box24) : null, r.box26 ? amt(r.box26) : null,
        [r.cppExempt ? ye.exempt.cpp : "", r.eiExempt ? ye.exempt.ei : ""].filter(Boolean).join(", ") || null,
        box45,
      ]),
      total: [dict.company.common.total, null, amt(sum.box14), amt(sum.box16), amt(sum.box16A), amt(sum.box18), amt(sum.box22), null, null, null, null],
    });
    if (y.t4a.length === 0) {
      base.notes.push(ye.notes.noContractors);
    } else {
      base.notes.push(ye.notes.t4a);
      base.lines.push(fmt(ye.slipCountT4a, { n: String(y.t4aSummary.slips) }));
      base.tables.push({ title: ye.t4aSummary, columns: summaryCols, rows: [line("048", y.t4aSummary.box048), line("022", y.t4aSummary.box022)] });
      base.tables.push({
        title: ye.t4aSlips,
        columns: [
          { label: t.name, kind: "text" }, { label: ye.boxes.bn, kind: "text" }, { label: ye.boxes.sin, kind: "text" },
          { label: ye.boxes["048"], kind: "money" }, { label: ye.boxes.required, kind: "text" },
        ],
        rows: y.t4a.map((c) => [c.name, c.businessNumber, sin(c.sinLast4), amt(c.box048), c.slipRequired ? ye.yes : ye.no]),
      });
    }
    return { ...base, query, fileName, filters, ...(alert ? { alert } : {}) };
  }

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
    if (company.craPayrollAccount) base.lines.push(kv(t.craAccount, `${company.craPayrollAccount}`));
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

