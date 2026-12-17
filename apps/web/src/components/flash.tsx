"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircleIcon } from "./icons";

/**
 * Success message after an action: actions redirect with ?done=<key>, this shows the
 * matching message, then tidies the URL. Render inside <Suspense>.
 */
export function Flash({ messages }: { messages: Record<string, string> }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const key = params.get("done");
  const [shown, setShown] = useState<string | null>(null);
  const [seen, setSeen] = useState<string | null>(null);

  // Pick up a new ?done= during render (React's pattern for state derived from props).
  if (key && key !== seen) {
    setSeen(key);
    setShown(key);
  }

  useEffect(() => {
    if (!key) return;
    const rest = new URLSearchParams(params);
    rest.delete("done");
    router.replace(pathname + (rest.size ? `?${rest}` : ""), { scroll: false });
  }, [key, params, pathname, router]);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => { setShown(null); setSeen(null); }, 6000);
    return () => clearTimeout(t);
  }, [shown]);

  const text = shown ? messages[shown] : null;
  if (!text) return null;
  return (
    <div role="status" className="fixed right-6 top-20 z-50 flex max-w-sm items-start gap-3 rounded-xl border border-emerald-200 bg-white p-4 shadow-lg animate-[flash-in_.25s_ease-out] no-print">
      <CheckCircleIcon className="h-5 w-5 shrink-0 text-emerald-600" />
      <p className="text-sm text-slate-800">{text}</p>
      <button onClick={() => { setShown(null); setSeen(null); }} className="ml-2 text-slate-400 hover:text-slate-600" aria-label="Close">×</button>
    </div>
  );
}
