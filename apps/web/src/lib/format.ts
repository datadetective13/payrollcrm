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
