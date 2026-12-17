// Prints the engine's results for the PDOC verification cases, to compare side by side with PDOC.
// Usage: npx tsx scripts/pdoc-checklist.ts
import { calculatePayPeriod, type PayPeriodInput } from "../src";
import data from "../test/fixtures/pdoc/cases.json" with { type: "json" };

console.log("| Case | CPP | CPP2 | EI | Federal tax | Ontario tax | PDOC entered? |");
console.log("|---|---:|---:|---:|---:|---:|---|");
for (const c of data.cases) {
  const r = calculatePayPeriod(c.input as PayPeriodInput);
  console.log(`| ${c.description} | ${r.cpp.toFixed2()} | ${r.cpp2.toFixed2()} | ${r.ei.toFixed2()} | ${r.federalTax.toFixed2()} | ${r.provincialTax.toFixed2()} | ${c.pdoc ? "yes" : "no"} |`);
}
