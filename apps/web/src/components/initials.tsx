export function Initials({ first, last }: { first: string; last: string }) {
  return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600" aria-hidden="true">{first[0]}{last[0]}</span>;
}
