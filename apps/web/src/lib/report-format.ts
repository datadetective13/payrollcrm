import { date, money, monthShort } from "./format";

/**
 * Cells hold raw values so a CSV gets plain numbers: money "1234.56", hours "80.00", dates
 * "2026-12-25", months "2026-12". Screen and PDF format them by column kind.
 */
export type ColumnKind = "text" | "money" | "count" | "hours" | "date" | "month";
/** `width`: relative print width, when the default for the kind doesn't suit (short codes, long descriptions). */
export type ReportColumn = { label: string; kind: ColumnKind; width?: number };
export type Cell = string | null;
export type ReportTable = { title?: string; columns: ReportColumn[]; rows: Cell[][]; total?: Cell[] };

const isNumeric = (k: ColumnKind) => k === "money" || k === "count" || k === "hours";
export const alignRight = (k: ColumnKind) => isNumeric(k);

const twoPlaces = (lang: string, v: string) =>
  new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v));

/** A cell as people read it: $1,234.56, Dec 25, 2026, December 2026. `plain` drops the $ (for wide printed tables). */
export function cellText(kind: ColumnKind, v: Cell, lang: string, plain = false): string {
  if (v === null || v === "") return "";
  switch (kind) {
    case "money": return plain ? twoPlaces(lang, v) : money(lang, v);
    case "hours": return twoPlaces(lang, v);
    case "date": return date(lang, v);
    case "month": return monthShort(lang, v, true);
    default: return v;
  }
}

/**
 * CSV for Excel: UTF-8 with a byte-order mark (keeps é and ç), CRLF line ends, plain numbers.
 * Text that starts like a formula gets a leading apostrophe so a spreadsheet won't run it.
 */
export function reportCsv(r: { tables: ReportTable[] }): string {
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const text = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  const line = (cells: Cell[], cols: ReportColumn[]) =>
    cells.map((c, i) => esc(c === null ? "" : cols[i]!.kind === "text" ? text(c) : c)).join(",");
  const blocks = r.tables.map((tb) => {
    const out: string[] = [];
    if (r.tables.length > 1 && tb.title) out.push(esc(tb.title)); // several tables: label each
    out.push(tb.columns.map((c) => esc(c.label)).join(","));
    for (const row of tb.rows) out.push(line(row, tb.columns));
    if (tb.total) out.push(line(tb.total, tb.columns));
    return out.join("\r\n");
  });
  return `\uFEFF${blocks.join("\r\n\r\n")}\r\n`;
}
