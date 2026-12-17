"use client";
import { useState } from "react";

type T = { payType: string; salary: string; hourly: string; annualSalary: string; hourlyRate: string; defaultHours: string };

export function PayFields({ t }: { t: T }) {
  const [type, setType] = useState<"SALARY" | "HOURLY">("SALARY");
  return (
    <fieldset className="space-y-3">
      <legend className="label">{t.payType}</legend>
      <div className="flex gap-4 text-sm">
        {(["SALARY", "HOURLY"] as const).map((v) => (
          <label key={v} className="flex items-center gap-2">
            <input type="radio" name="payType" value={v} checked={type === v} onChange={() => setType(v)} />
            {v === "SALARY" ? t.salary : t.hourly}
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="payRate">{type === "SALARY" ? t.annualSalary : t.hourlyRate}</label>
          <input id="payRate" name="payRate" required inputMode="decimal" className="field" />
        </div>
        {type === "HOURLY" && (
          <div>
            <label className="label" htmlFor="defaultHours">{t.defaultHours}</label>
            <input id="defaultHours" name="defaultHours" inputMode="decimal" className="field" />
          </div>
        )}
      </div>
    </fieldset>
  );
}
