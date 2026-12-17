// Product name and mark live here (and in the dictionaries' meta.title) so a client brand is one change.
export function Logo({ name, className = "" }: { name: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-700 text-white shadow-sm" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 16.5c3 0 3-9 7-9s4 9 7 9" />
        </svg>
      </span>
      <span>{name}</span>
    </span>
  );
}
