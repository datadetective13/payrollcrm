import type { Company } from "@payroll/db";
import type { getPayStub } from "@payroll/service";
import { Money } from "@payroll/payroll-engine";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import { date, money } from "./format";

type Slip = NonNullable<Awaited<ReturnType<typeof getPayStub>>>;
type Amount = { toString(): string } | null | undefined;

/** A table row: label, then cells; `strong` rows are totals. */
export type Row = { cells: string[]; strong?: boolean };
export type Table = { title: string; head: string[]; rows: Row[]; align: ("left" | "right")[] };

/** Everything a payslip shows, already formatted: rendered as HTML on screen and as a PDF. */
export type PayslipModel = {
  contractor: boolean;
  title: string;
  banner: string;
  employer: string[];
  employee: string[];
  details: [string, string][];
  taxData: Table | null;
  earnings: Table;
  deductions: Table | null;
  net: Row;
  vacation: [string, string][] | null;
  summary: Table;
  distribution: Table;
  amountInWords: string | null;
  notes: string[];
  footer: string;
  fileName: string;
};

const m = (x: Amount) => Money.of(x ? x.toString() : "0");

/** Big Canadian banks and credit-union centrals by institution number. */
const BANKS: Record<string, string> = {
  "001": "Bank of Montreal", "002": "Scotiabank", "003": "RBC Royal Bank", "004": "TD Canada Trust", "006": "National Bank of Canada",
  "010": "CIBC", "016": "HSBC Bank Canada", "030": "Canadian Western Bank", "039": "Laurentian Bank", "219": "ATB Financial",
  "540": "Manulife Bank", "614": "Tangerine", "621": "Peoples Trust", "815": "Desjardins", "828": "Central 1 Credit Union", "837": "Meridian Credit Union",
};

export function payslipModel(slip: Slip, company: Company, dict: Dictionary, lang: string): PayslipModel {
  const t = dict.company.payslip;
  const { stub } = slip;
  const run = stub.payRun;
  const e = stub.employee;
  const contractor = stub.workerType === "CONTRACTOR";
  const $ = (v: Amount) => money(lang, v?.toString() ?? "0");
  const pct = (rate: Amount) => new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { style: "percent", maximumFractionDigits: 2 }).format(Number(rate?.toString() ?? 0));
  const num = (v: Amount) => new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v?.toString() ?? 0));

  // Year to date. A draft isn't counted in the database totals yet, so add this pay to them.
  const counted = run.status === "APPROVED" || run.status === "PAID";
  const y = slip.ytd;
  const ytd = (k: keyof typeof y, current: Amount) => (counted ? m(y[k]) : m(y[k]).plus(m(current)));
  const yGross = ytd("gross", stub.gross);
  const yDeductions = ["cpp", "cpp2", "ei", "federalTax", "provincialTax"].reduce((a, k) => a.plus(ytd(k as keyof typeof y, stub[k as "cpp"])), Money.zero());
  const deductions = Money.sum([stub.cpp, stub.cpp2, stub.ei, stub.federalTax, stub.provincialTax].map((x) => x.toString()));

  const freq = dict.company.settings.freq[run.frequency];
  const address = (lines: (string | null | undefined)[]) => lines.filter((l): l is string => Boolean(l && l.trim()));
  const employer = address([
    company.legalName,
    company.addressLine1 ? `${company.addressLine1}${company.addressLine2 ? `, ${company.addressLine2}` : ""}` : null,
    company.city ? `${company.city}, ${company.province} ${company.postalCode ?? ""}`.trim() : null,
  ]);
  const employee = address([
    stub.employeeName,
    e.addressLine1 ? `${e.addressLine1}${e.addressLine2 ? `, ${e.addressLine2}` : ""}` : null,
    e.city ? `${e.city}, ${e.addressProvince ?? ""} ${e.postalCode ?? ""}`.replace(/\s+/g, " ").trim() : null,
  ]);

  const details: [string, string][] = [
    ...(stub.occupation ? [[t.jobTitle, stub.occupation] as [string, string]] : []),
    [t.advice, stub.id.replace(/-/g, "").slice(-12).toUpperCase()],
    [t.periodBegin, date(lang, run.periodStart)],
    [t.periodEnd, date(lang, run.periodEnd)],
    [t.payFrequency, freq],
    ...(e.sinLast4 ? [[t.sin, `•••-••${e.sinLast4.slice(0, 1)}-${e.sinLast4.slice(1)}`] as [string, string]] : []),
    ...(contractor && e.businessNumber ? [[t.bn, e.businessNumber] as [string, string]] : []),
  ];

  const factors = stub.factors as Record<string, string>;
  const taxData: Table | null = contractor ? null : {
    title: t.taxData, head: ["", t.federal, t.ontario], align: ["left", "right", "right"],
    rows: [
      { cells: [t.netClaim, num(factors["regular.federal.TC"] ?? e.td1FederalClaim), num(factors["regular.ontario.TCP"] ?? e.td1OntarioClaim)] },
      { cells: [t.additional, num(e.additionalTax), num(0)] },
    ],
  };

  // Earnings: regular, vacation, bonus, total. Hourly rate is what this pay used (regular ÷ hours).
  const hours = stub.hours ? m(stub.hours) : null;
  const rate = hours && hours.gt(0) ? m(stub.regularPay).dividedBy(hours).toCents() : null;
  const regularLabel = e.payType === "SALARY" ? t.salary : e.payType === "FIXED" ? t.fixed : t.regular;
  const earningRows: Row[] = [
    { cells: [regularLabel, rate ? num(rate) : "", hours ? num(hours) : "", hours ? num(ytd("hours", stub.hours)) : "", $(stub.regularPay), $(ytd("regularPay", stub.regularPay))] },
  ];
  const yVacation = ytd("vacationPay", stub.vacationPay);
  if (m(stub.vacationPay).gt(0) || yVacation.gt(0)) {
    const label = m(stub.vacationTaken).gt(0) ? t.vacationBanked : t.vacation.replace("{rate}", stub.vacationRate && m(stub.vacationAccrued).isZero() ? `(${pct(stub.vacationRate)})` : "").trim();
    earningRows.push({ cells: [label, "", "", "", $(stub.vacationPay), $(yVacation)] });
  }
  const yBonus = ytd("bonus", stub.bonus);
  if (m(stub.bonus).gt(0) || yBonus.gt(0)) earningRows.push({ cells: [t.bonus, "", "", "", $(stub.bonus), $(yBonus)] });
  earningRows.push({ cells: [t.totalEarnings, "", hours ? num(hours) : "", hours ? num(ytd("hours", stub.hours)) : "", $(stub.gross), $(yGross)], strong: true });
  const earnings: Table = {
    title: t.earnings, head: [t.earnings, t.rate, t.hours, t.hoursYtd, t.thisPeriod, t.ytd],
    align: ["left", "right", "right", "right", "right", "right"], rows: earningRows,
  };

  const dRow = (label: string, k: "cpp" | "cpp2" | "ei" | "federalTax" | "provincialTax") => ({ cells: [label, $(stub[k]), $(ytd(k, stub[k]))] });
  const deductionsTable: Table | null = contractor ? null : {
    title: t.deductions, head: [t.deductions, t.thisPeriod, t.ytd], align: ["left", "right", "right"],
    rows: [
      dRow(t.cpp, "cpp"),
      ...(m(stub.cpp2).gt(0) || ytd("cpp2", stub.cpp2).gt(0) ? [dRow(t.cpp2, "cpp2")] : []),
      dRow(t.ei, "ei"), dRow(t.federalTax, "federalTax"), dRow(t.provincialTax, "provincialTax"),
      { cells: [t.totalDeductions, $(deductions), $(yDeductions)], strong: true },
    ],
  };

  const vacation: [string, string][] | null = e.vacationMode === "ACCRUED" || m(stub.vacationAccrued).gt(0) ? [
    [t.vacRate, stub.vacationRate ? pct(stub.vacationRate) : "—"],
    [t.vacAccrued, $(stub.vacationAccrued)],
    [t.vacTaken, $(stub.vacationTaken)],
    [t.vacBalance, $(slip.vacationBank)],
  ] : null;

  const summary: Table = {
    title: t.summary, head: [t.summary, t.sumEarnings, t.sumDeductions, t.sumNet], align: ["left", "right", "right", "right"],
    rows: [
      { cells: [t.rowThis, $(stub.gross), $(deductions), $(stub.net)] },
      { cells: [t.rowYtd, $(yGross), $(yDeductions), $(ytd("net", stub.net))], strong: true },
    ],
  };

  const direct = stub.paymentMethod === "DIRECT_DEPOSIT";
  const bank = stub.bankInstitution ? BANKS[stub.bankInstitution] ?? t.institution.replace("{n}", stub.bankInstitution) : "";
  const distribution: Table = {
    title: t.distribution, head: [t.type, t.amount, t.account, t.bank], align: ["left", "right", "left", "left"],
    rows: [{ cells: [t.method[stub.paymentMethod], $(stub.net), direct && stub.bankLast4 ? `***${stub.bankLast4}` : "—", direct ? bank : "—"] }],
  };

  const notes = contractor
    ? [t.contractorNote]
    : [t.employerContrib.replace("{cpp}", $(m(stub.employerCpp).plus(m(stub.employerCpp2)))).replace("{ei}", $(stub.employerEi))];
  const app = dict.meta.title;
  const safe = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

  return {
    contractor,
    title: contractor ? t.contractorTitle : t.title,
    banner: t.header.replace("{date}", date(lang, run.payDate)).replace("{freq}", freq),
    employer, employee, details, taxData, earnings, deductions: deductionsTable,
    net: { cells: [t.totalNet, $(stub.net), $(ytd("net", stub.net))], strong: true },
    vacation, summary, distribution,
    amountInWords: stub.paymentMethod === "CHEQUE" ? amountInWords(stub.net.toString(), lang) : null,
    notes,
    footer: t.footer.replace("{employer}", employer.join(", ")).replace("{app}", app),
    fileName: `payslip-${run.payDate.toISOString().slice(0, 10)}-${safe(stub.employeeName)}.pdf`,
  };
}

// ───────────────────────── amount in words (cheques) ─────────────────────────

const EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function enBelowThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(`${EN_ONES[Math.floor(n / 100)]} hundred`); n %= 100; }
  if (n >= 20) parts.push(EN_TENS[Math.floor(n / 10)]! + (n % 10 ? `-${EN_ONES[n % 10]}` : ""));
  else if (n > 0 || parts.length === 0) parts.push(EN_ONES[n]!);
  return parts.join(" ");
}

function enWords(n: number): string {
  if (n === 0) return "zero";
  const scales: [number, string][] = [[1_000_000_000, "billion"], [1_000_000, "million"], [1_000, "thousand"]];
  const parts: string[] = [];
  for (const [size, word] of scales) {
    if (n >= size) { parts.push(`${enBelowThousand(Math.floor(n / size))} ${word}`); n %= size; }
  }
  if (n) parts.push(enBelowThousand(n));
  return parts.join(" ");
}

const FR_ONES = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const FR_TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

function frBelowHundred(n: number): string {
  if (n < 20) return FR_ONES[n]!;
  if (n < 70) {
    const tens = FR_TENS[Math.floor(n / 10)]!, u = n % 10;
    return u === 0 ? tens : u === 1 ? `${tens} et un` : `${tens}-${FR_ONES[u]}`;
  }
  if (n < 80) return n === 71 ? "soixante et onze" : `soixante-${FR_ONES[n - 60]}`;
  return n === 80 ? "quatre-vingts" : `quatre-vingt-${FR_ONES[n - 80]}`;
}

/** `final`: nothing follows, so "deux cents" / "quatre-vingts" keep their s. */
function frBelowThousand(n: number, final: boolean): string {
  const h = Math.floor(n / 100), rest = n % 100;
  let out = h === 0 ? "" : h === 1 ? "cent" : `${FR_ONES[h]} cent${rest === 0 && final ? "s" : ""}`;
  if (rest) {
    let r = frBelowHundred(rest);
    if (rest === 80 && !final) r = "quatre-vingt";
    out = out ? `${out} ${r}` : r;
  }
  return out || "zéro";
}

function frWords(n: number): string {
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const millions = Math.floor(n / 1_000_000), thousands = Math.floor((n % 1_000_000) / 1000), rest = n % 1000;
  if (millions) parts.push(`${frBelowThousand(millions, true)} million${millions > 1 ? "s" : ""}`);
  if (thousands) parts.push(thousands === 1 ? "mille" : `${frBelowThousand(thousands, false)} mille`);
  if (rest) parts.push(frBelowThousand(rest, true));
  return parts.join(" ");
}

/** "692.65" → "Six hundred ninety-two and 65/100 dollars" (fr: "Six cent quatre-vingt-douze dollars et 65/100"). */
export function amountInWords(amount: string, lang: string): string {
  const [whole = "0", cents = "00"] = Money.of(amount).toFixed2().split(".");
  const n = Number(whole);
  // French: "un million de dollars" when nothing follows the millions.
  const fr = `${frWords(n)}${n >= 1_000_000 && n % 1_000_000 === 0 ? " de" : ""} dollar${n > 1 ? "s" : ""} et ${cents}/100`;
  const words = lang === "fr" ? fr : `${enWords(n)} and ${cents}/100 dollars`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}
