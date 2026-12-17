import Link from "next/link";
import { Suspense } from "react";
import { listPayRuns } from "@payroll/service";
import { can, companyContext } from "@/lib/company";
import { date, money } from "@/lib/format";
import { getDictionary } from "../../../../dictionaries";
import { Loading } from "../loading-text";
import { StatusBadge } from "@/components/status-badge";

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
    <section className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">{t.title}</h2>
        {can(membership.role, "manage") && <Link href={`${base}/payruns/new`} className="btn-primary">{t.new}</Link>}
      </div>
      {runs.length === 0 ? <p className="text-sm text-slate-500">{dict.company.common.none}</p> : (
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500"><tr><th className="py-2">{t.payDate}</th><th>{t.period}</th><th>{t.employees}</th><th className="text-right">{t.gross}</th><th className="text-right">{t.net}</th><th className="pl-4">Status</th></tr></thead>
          <tbody className="divide-y">
            {runs.map((r) => (
              <tr key={r.id}>
                <td className="py-2"><Link href={`${base}/payruns/${r.id}`} className="font-medium text-emerald-800 hover:underline">{date(lang, r.payDate)}</Link></td>
                <td>{date(lang, r.periodStart)} – {date(lang, r.periodEnd)}</td>
                <td>{r._count.stubs}</td>
                <td className="text-right">{money(lang, r.totalGross)}</td>
                <td className="text-right">{money(lang, r.totalNet)}</td>
                <td className="pl-4"><StatusBadge status={r.status} label={t.status[r.status]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
