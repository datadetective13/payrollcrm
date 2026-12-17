type Amount = { toString(): string } | string | number | null | undefined;

const locale = (lang: string) => (lang === "fr" ? "fr-CA" : "en-CA");

export function money(lang: string, value: Amount): string {
  return new Intl.NumberFormat(locale(lang), { style: "currency", currency: "CAD" }).format(Number(value?.toString() ?? 0));
}

export function date(lang: string, value: Date | string): string {
  const d = typeof value === "string" ? new Date(`${value.slice(0, 10)}T00:00:00Z`) : value;
  return new Intl.DateTimeFormat(locale(lang), { dateStyle: "medium", timeZone: "UTC" }).format(d);
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Short money for chart axes: $12k, $1.2M. */
export function compactMoney(lang: string, n: number): string {
  return new Intl.NumberFormat(locale(lang), { style: "currency", currency: "CAD", notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** "2026-11" → "Nov" (or "November 2026" when long). */
export function monthShort(lang: string, ym: string, long = false): string {
  const d = new Date(`${ym}-01T00:00:00Z`);
  return new Intl.DateTimeFormat(locale(lang), long ? { month: "long", year: "numeric", timeZone: "UTC" } : { month: "short", timeZone: "UTC" }).format(d);
}

/** "today" / "tomorrow" / "in 8 days" relative to now (UTC dates). */
export function relativeDays(when: Date, words: { today: string; tomorrow: string; inDays: string }, now = new Date()): string {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((when.getTime() - today) / 86_400_000);
  if (days <= 0) return words.today;
  if (days === 1) return words.tomorrow;
  return words.inDays.replace("{n}", String(days));
}
