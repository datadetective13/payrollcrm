import { CheckIcon } from "./icons";

/** Horizontal progress steps: done ✓, current (highlighted), upcoming. */
export function Stepper({ steps, current, failed = false }: { steps: string[]; current: number; failed?: boolean }) {
  return (
    <ol className="flex items-center gap-2 text-sm">
      {steps.map((label, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                done ? "bg-emerald-600 text-white" : now ? (failed ? "bg-red-600 text-white" : "bg-emerald-100 text-emerald-800 ring-2 ring-emerald-600") : "bg-slate-100 text-slate-500"
              }`}
            >
              {done ? <CheckIcon className="h-4 w-4" /> : i + 1}
            </span>
            <span className={`${now ? "font-semibold text-slate-900" : done ? "text-slate-700" : "text-slate-400"} hidden sm:inline`}>{label}</span>
            {i < steps.length - 1 && <span className={`mx-1 h-px w-6 sm:w-10 ${done ? "bg-emerald-600" : "bg-slate-200"}`} />}
          </li>
        );
      })}
    </ol>
  );
}
