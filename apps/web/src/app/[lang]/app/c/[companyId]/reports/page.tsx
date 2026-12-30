import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon } from "@/components/icons";
import { REPORT_KEYS } from "@/lib/reports";
import { getDictionary } from "../../../../dictionaries";
import { Loading } from "../loading-text";

type Props = PageProps<"/[lang]/app/c/[companyId]/reports">;

export default function ReportsPage({ params }: Props) {
  return <Suspense fallback={<Loading />}><Reports params={params} /></Suspense>;
}

/** The reports hub: one card per report. */
async function Reports({ params }: { params: Props["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.reports;
  const base = `/${lang}/app/c/${companyId}/reports`;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">{t.title}</h1>
        <p className="muted mt-1">{t.hubHelp}</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {REPORT_KEYS.map((k) => (
          <li key={k}>
            <Link href={`${base}/${k}`} className="card group flex h-full flex-col gap-2 transition hover:border-emerald-300 hover:shadow-md">
              <h2 className="text-lg font-semibold">{t.cards[k].title}</h2>
              <p className="flex-1 text-sm text-slate-600">{t.cards[k].help}</p>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700">
                {t.open}<ArrowRightIcon className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
