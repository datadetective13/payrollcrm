"use client";
import { PrintIcon } from "@/components/icons";

export function PrintButton({ label }: { label: string }) {
  return <button onClick={() => window.print()} className="btn-secondary gap-2"><PrintIcon className="h-4 w-4" />{label}</button>;
}
