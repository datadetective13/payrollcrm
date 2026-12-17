"use client";
export function PrintButton({ label }: { label: string }) {
  return <button onClick={() => window.print()} className="mt-2 text-sm text-emerald-800 underline print:hidden">{label}</button>;
}
