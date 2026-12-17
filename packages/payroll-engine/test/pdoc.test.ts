// Exact, to-the-cent comparison with CRA's Payroll Deductions Online Calculator (PDOC).
// Cases whose `pdoc` results haven't been entered yet are reported as todo.
import { describe, expect, it } from "vitest";
import { calculatePayPeriod, type PayPeriodInput } from "../src";
import data from "./fixtures/pdoc/cases.json";

type Expected = { cpp: string; cpp2: string; ei: string; federalTax: string; provincialTax: string };

describe("matches PDOC to the cent", () => {
  for (const c of data.cases) {
    const expected = c.pdoc as Expected | null;
    if (!expected) {
      it.todo(`${c.id}: ${c.description} (PDOC result not entered yet)`);
      continue;
    }
    it(`${c.id}: ${c.description}`, () => {
      const r = calculatePayPeriod(c.input as PayPeriodInput);
      expect({
        cpp: r.cpp.toFixed2(), cpp2: r.cpp2.toFixed2(), ei: r.ei.toFixed2(),
        federalTax: r.federalTax.toFixed2(), provincialTax: r.provincialTax.toFixed2(),
      }).toEqual(expected);
    });
  }
});
