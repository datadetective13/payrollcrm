import { Money, ratesForPayDate } from "@payroll/payroll-engine";

type Templates = {
  annual: string; fed: string; on: string; ohp: string; surtax: string; reduction: string;
  bonusLine: string; cppLine: string; cpp2Line: string; eiLine: string; employerLine: string;
};
type StubAmounts = {
  payDate: Date; federalTax: string; provincialTax: string; cpp: string; cpp2: string; ei: string;
  employerCpp: string; employerEi: string;
};

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "");
const num = (f: Record<string, string>, k: string) => Money.of(f[k] ?? "0");

/**
 * Turns the engine's CRA formula factors into sentences a non-accountant can follow.
 * Per-pay pieces are derived so that they add up to the amounts on the stub.
 */
export function explainStub(factors: Record<string, string>, stub: StubAmounts, t: Templates, money: (v: string) => string, percent: (v: number) => string): string[] {
  const rates = ratesForPayDate(stub.payDate);
  const P = Number(factors["P"] ?? "26");
  const out: string[] = [];
  const A = num(factors, "regular.A");
  out.push(fill(t.annual, { pay: money(factors["I"] ?? "0"), p: String(P), annual: money(A.toFixed2()) }));

  // Federal: R×A − K is tax before credits; T1 is the yearly tax after credits.
  const fedBefore = num(factors, "regular.federal.R").times(A.toFixed2()).minus(num(factors, "regular.federal.K"));
  const fedYear = num(factors, "regular.federal.T1");
  const fedPerPay = fedYear.dividedBy(P).toCents();
  out.push(fill(t.fed, {
    annual: money(A.toFixed2()), before: money(fedBefore.toFixed2()), bpa: money(num(factors, "regular.federal.TC").toFixed2()),
    year: money(fedYear.toFixed2()), perPay: money(fedPerPay.toFixed2()),
  }));

  // Ontario: V×A − KP before credits; then surtax, health premium and tax reduction.
  const onBefore = num(factors, "regular.ontario.V").times(A.toFixed2()).minus(num(factors, "regular.ontario.KP"));
  const onYear = num(factors, "regular.ontario.T2");
  const onPerPay = onYear.dividedBy(P).toCents();
  const V1 = num(factors, "regular.ontario.V1"), V2 = num(factors, "regular.ontario.V2"), S = num(factors, "regular.ontario.S");
  const extras = (V1.gt(0) ? fill(t.surtax, { amount: money(V1.toFixed2()) }) : "")
    + (V2.gt(0) ? fill(t.ohp, { amount: money(V2.toFixed2()) }) : "")
    + (S.gt(0) ? fill(t.reduction, { amount: money(S.toFixed2()) }) : "");
  out.push(fill(t.on, {
    annual: money(A.toFixed2()), before: money(onBefore.toFixed2()), bpa: money(num(factors, "regular.ontario.TCP").toFixed2()),
    extras, year: money(onYear.toFixed2()), perPay: money(onPerPay.toFixed2()),
  }));

  if (num(factors, "B").gt(0)) {
    out.push(fill(t.bonusLine, {
      fed: money(Money.of(stub.federalTax).minus(fedPerPay.toFixed2()).toFixed2()),
      on: money(Money.of(stub.provincialTax).minus(onPerPay.toFixed2()).toFixed2()),
    }));
  }

  if (Money.of(stub.cpp).gt(0)) {
    const exempt = Money.of(rates.cpp.basicExemption).dividedBy(P).truncateCents();
    out.push(fill(t.cppLine, { rate: percent(Number(rates.cpp.totalRate)), exempt: money(exempt.toFixed2()), amount: money(stub.cpp) }));
  }
  if (Money.of(stub.cpp2).gt(0)) out.push(fill(t.cpp2Line, { amount: money(stub.cpp2) }));
  if (Money.of(stub.ei).gt(0)) out.push(fill(t.eiLine, { rate: percent(Number(rates.ei.employeeRate)), amount: money(stub.ei) }));
  out.push(fill(t.employerLine, { cpp: money(stub.employerCpp), ei: money(stub.employerEi) }));
  return out;
}
