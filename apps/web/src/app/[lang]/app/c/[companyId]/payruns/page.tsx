import Link from "next/link";
import { Suspense } from "react";
import { listPayRuns } from "@payroll/service";
import { PayIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { getDictionary } from "../../../../dictionaries";
import { Loading } from "../loading-text";

export default function PayRunsPage({ params }: PageProps<"/[lang]/app/c/[companyId]/payruns">) {
  return <Suspense fallback={<Loading />}><PayRuns params={params} /></Suspense>;
}

async function PayRuns({ params }: { params: PageProps<"/[lang]/app/c/[companyId]/payruns">["params"] }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.payRuns;
  const { ctx, membership } = await companyContext(lang, companyId);
  const runs = await listPayRuns(ctx);
  const base = `/${lang}/app/c/${companyId}`;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="page-title">{t.title}</h1>
        {can(membership.role, "manage") && <Link href={`${base}/payruns/new`} className="btn-primary gap-2"><PayIcon className="h-4 w-4" />{t.new}</Link>}
      </div>
      {runs.length === 0 ? <p className="card text-sm text-slate-500">{t.noRuns}</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50"><tr>
              <th className="th">{t.payDate}</th><th className="th">{t.period}</th><th className="th text-right">{t.employees}</th>
              <th className="th text-right">{t.gross}</th><th className="th text-right">{t.net}</th><th className="th">Status</th>
            </tr></thead>
            <tbody className="divide-y">
              {runs.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="td"><Link href={`${base}/payruns/${r.id}`} className="font-medium text-emerald-800 hover:underline">{date(lang, r.payDate)}</Link></td>
                  <td className="td text-slate-600">{date(lang, r.periodStart)} – {date(lang, r.periodEnd)}</td>
                  <td className="td text-right">{r._count.stubs}</td>
                  <td className="td text-right">{money(lang, r.totalGross)}</td>
                  <td className="td text-right">{money(lang, r.totalNet)}</td>
                  <td className="td"><StatusBadge status={r.status} label={t.status[r.status]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
