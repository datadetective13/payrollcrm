import Link from "next/link";
import { Suspense } from "react";
import { getDashboard, hasCompanyAddress, isReadyForPayroll, listPayRuns } from "@payroll/service";
import type { Company, PayFrequency } from "@payroll/db";
import { ActionForm } from "@/components/action-form";
import { CostChart } from "@/components/cost-chart";
import { AlertIcon, ArrowRightIcon, BankIcon, CalendarIcon, CheckCircleIcon, ClockIcon, PayIcon, UsersIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { can, companyContext } from "@/lib/company";
import { compactMoney, date, money, monthShort, relativeDays } from "@/lib/format";
import { fmt, getDictionary } from "../../../dictionaries";
import { addSampleEmployees } from "./actions";
import { Loading } from "./loading-text";

type Params = PageProps<"/[lang]/app/c/[companyId]">["params"];

export default function OverviewPage({ params }: PageProps<"/[lang]/app/c/[companyId]">) {
  return <Suspense fallback={<Loading />}><Overview params={params} /></Suspense>;
}

async function Overview({ params }: { params: Params }) {
  const { lang, companyId } = await params;
  const dict = await getDictionary();
  const t = dict.company.overview;
  const { ctx, company, membership } = await companyContext(lang, companyId);
  const [d, runs] = await Promise.all([getDashboard(ctx, company.payFrequency), listPayRuns(ctx)]);
  const base = `/${lang}/app/c/${companyId}`;
  const ready = isReadyForPayroll(company);
  const hasPaid = runs.some((r) => r.status === "PAID");

  if (!ready || d.employees === 0 || !hasPaid) {
    return (
      <div className="space-y-6">
        <GettingStarted lang={lang} companyId={companyId} dict={dict} ready={ready} employees={d.employees + d.contractors} hasPaid={hasPaid} canManage={can(membership.role, "manage")} />
        <CompanyCard lang={lang} company={company} dict={dict} schedules={d.paydays} canManage={can(membership.role, "manage")} />
      </div>
    );
  }

  const rel = (x: Date) => relativeDays(x, { today: t.today, tomorrow: t.tomorrow, inDays: t.inDays });
  const nextCra = d.craDue[0];
  const tiles = [
    { icon: CalendarIcon, label: t.nextPayday, value: date(lang, d.nextPayday), sub: rel(d.nextPayday), href: `${base}/payruns/new`, cta: t.runNow },
    { icon: PayIcon, label: t.lastPayroll, value: d.lastRun ? money(lang, d.lastRun.totalEmployerCost) : "—", sub: d.lastRun ? fmt(t.paidOn, { date: date(lang, d.lastRun.payDate) }) : "", href: d.lastRun ? `${base}/payruns/${d.lastRun.id}` : undefined },
    { icon: BankIcon, label: t.craOwed, value: money(lang, d.craOwed), sub: nextCra ? fmt(t.dueBy, { date: date(lang, nextCra.dueDate) }) : "", href: `${base}/reports` },
    { icon: UsersIcon, label: t.employeesTile, value: String(d.employees), sub: (d.contractors ? fmt(t.contractorsN, { n: String(d.contractors) }) + " · " : "") + fmt(t.ytdCost, {}) + ": " + compactMoney(lang, Number(d.ytdCost.toFixed2())), href: `${base}/employees` },
  ];

  type Item = { tone: "red" | "amber" | "green"; text: string; note?: string; href?: string };
  const attention: Item[] = [
    ...d.openRuns.map((r): Item => ({ tone: "amber", text: fmt(r.status === "DRAFT" ? t.draftWaiting : t.approvedWaiting, { date: date(lang, r.payDate) }), href: `${base}/payruns/${r.id}` })),
    ...d.returned.map((r): Item => ({ tone: "red", text: fmt(t.returned, { name: r.employeeName, amount: money(lang, r.amount), reason: r.returnReason ?? "" }), note: t.returnedAction, href: `${base}/payruns/${r.payRunId}` })),
    ...d.failedRuns.map((r): Item => ({ tone: r.resolved ? "green" : "red", text: fmt(t.bounced, { date: date(lang, r.payDate) }), ...(r.resolved ? { note: t.bouncedResolved } : {}), href: `${base}/payruns/${r.id}` })),
  ];
  const upcoming = [
    ...d.paydays.map((p) => ({
      icon: CalendarIcon, title: d.paydays.length > 1 ? fmt(t.paydayFreq, { freq: dict.company.settings.freq[p.frequency] }) : t.payday,
      when: p.date, detail: fmt(dict.company.details.people, { n: String(p.count) }),
    })),
    ...d.craDue.map((c) => ({ icon: BankIcon, title: fmt(t.craPayment, { month: monthShort(lang, c.periodMonth, true) }), when: c.dueDate, detail: money(lang, c.amount) })),
  ].sort((a, b) => a.when.getTime() - b.when.getTime());

  const points = d.months.map((m) => ({
    label: monthShort(lang, m.month), value: Number(m.cost.toFixed2()), display: money(lang, m.cost.toFixed2()),
    detail: [{ label: t.netPay, value: money(lang, m.net.toFixed2()) }, { label: t.toCra, value: money(lang, m.remittance.toFixed2()) }],
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{dict.company.nav.overview}</h1>
        {can(membership.role, "manage") && <Link href={`${base}/payruns/new`} className="btn-primary gap-2"><PayIcon className="h-4 w-4" />{t.runNow}</Link>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value, sub, href }) => {
          const body = (
            <>
              <div className="flex items-center gap-2 text-sm text-slate-500"><Icon className="h-4 w-4" />{label}</div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
              <p className="mt-1 text-sm text-slate-500">{sub}</p>
            </>
          );
          return href
            ? <Link key={label} href={href} className="card p-5 transition hover:border-emerald-300 hover:shadow-md">{body}</Link>
            : <div key={label} className="card p-5">{body}</div>;
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <CostChart lang={lang} points={points} title={t.costChart} tableLabel={t.asTable} chartLabel={t.asChart} monthLabel={t.month} valueLabel={t.cost} />
        </section>

        <section className="card space-y-4">
          <h2 className="font-medium">{t.upcoming}</h2>
          <ul className="space-y-3">
            {upcoming.map((u) => (
              <li key={u.title + u.when.toISOString()} className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><u.icon className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{u.title}</p>
                  <p className="text-sm text-slate-500">{date(lang, u.when)} · {rel(u.when)}</p>
                </div>
                <span className="text-sm tabular-nums text-slate-700">{u.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="font-medium">{t.attention}</h2>
          {attention.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircleIcon className="h-5 w-5" />{t.allGood}</p>
          ) : (
            <ul className="space-y-2">
              {attention.map((a, i) => {
                const Icon = a.tone === "green" ? CheckCircleIcon : a.tone === "amber" ? ClockIcon : AlertIcon;
                const tone = { red: "border-red-200 bg-red-50 text-red-900", amber: "border-amber-200 bg-amber-50 text-amber-900", green: "border-slate-200 bg-slate-50 text-slate-700" }[a.tone];
                const iconTone = { red: "text-red-600", amber: "text-amber-600", green: "text-emerald-600" }[a.tone];
                const inner = (
                  <>
                    <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconTone}`} />
                    <div className="text-sm"><p>{a.text}</p>{a.note && <p className="mt-0.5 opacity-75">{a.note}</p>}</div>
                  </>
                );
                return <li key={i}>{a.href ? <Link href={a.href} className={`flex gap-3 rounded-lg border p-3 hover:shadow-sm ${tone}`}>{inner}</Link> : <div className={`flex gap-3 rounded-lg border p-3 ${tone}`}>{inner}</div>}</li>;
              })}
            </ul>
          )}
        </section>

        <section className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">{t.recentRuns}</h2>
            <Link href={`${base}/payruns`} className="text-sm text-emerald-700 hover:underline">{t.viewAll}</Link>
          </div>
          <ul className="divide-y">
            {runs.slice(0, 5).map((r) => (
              <li key={r.id}>
                <Link href={`${base}/payruns/${r.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-emerald-800">
                  <span className="font-medium">{date(lang, r.payDate)}</span>
                  <span className="flex items-center gap-3">
                    <span className="tabular-nums text-slate-600">{money(lang, r.totalGross)}</span>
                    <StatusBadge status={r.status} label={dict.company.payRuns.status[r.status]} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <CompanyCard lang={lang} company={company} dict={dict} schedules={d.paydays} canManage={can(membership.role, "manage")} />
    </div>
  );
}

/** Legal name, full address, registration numbers and pay schedules, with a link to edit them. */
function CompanyCard({ lang, company, dict, schedules, canManage }: {
  lang: string; company: Company; dict: Awaited<ReturnType<typeof getDictionary>>;
  schedules: { frequency: PayFrequency; count: number }[]; canManage: boolean;
}) {
  const t = dict.company.details;
  const settings = `/${lang}/app/c/${company.id}/settings`;
  const notSet = <span className="text-slate-400">{dict.company.common.notSet}</span>;
  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[10rem_1fr] gap-3 py-2"><dt className="text-slate-500">{label}</dt><dd>{value}</dd></div>
  );
  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">{t.title}</h2>
        {canManage && <Link href={settings} className="text-sm text-emerald-700 hover:underline">{dict.company.common.edit}</Link>}
      </div>
      <dl className="divide-y text-sm">
        {row(t.legalName, <span className="font-medium">{company.legalName}</span>)}
        {company.tradeName && company.tradeName !== company.legalName && row(t.tradeName, company.tradeName)}
        {row(t.address, hasCompanyAddress(company) ? (
          <address className="not-italic">
            {company.addressLine1}{company.addressLine2 ? `, ${company.addressLine2}` : ""}<br />
            {company.city}, {company.province} {company.postalCode}
          </address>
        ) : canManage ? <Link href={settings} className="text-amber-700 underline">{t.addAddress}</Link> : notSet)}
        {(company.phone || company.contactEmail) && row(t.contact, [company.phone, company.contactEmail].filter(Boolean).join(" · "))}
        {row(t.businessNumber, company.businessNumber ? <span className="font-mono">{company.businessNumber}</span> : notSet)}
        {row(t.craAccount, company.craPayrollAccount ? <span className="font-mono">{company.craPayrollAccount}</span> : notSet)}
        {row(t.province, dict.provinces[company.province])}
        {schedules.some((s) => s.count > 0) && row(t.schedules, schedules.filter((s) => s.count > 0).map((s) => `${dict.company.settings.freq[s.frequency]} (${fmt(t.people, { n: String(s.count) })})`).join(" · "))}
      </dl>
    </section>
  );
}

function GettingStarted({ lang, companyId, dict, ready, employees, hasPaid, canManage }: {
  lang: string; companyId: string; dict: Awaited<ReturnType<typeof getDictionary>>; ready: boolean; employees: number; hasPaid: boolean; canManage: boolean;
}) {
  const t = dict.company.overview;
  const base = `/${lang}/app/c/${companyId}`;
  const steps = [
    { label: t.stepSettings, done: ready, href: `${base}/settings` },
    { label: t.stepEmployees, done: employees > 0, href: `${base}/employees/new` },
    { label: t.stepPayRun, done: hasPaid, href: `${base}/payruns/new` },
  ];
  const next = steps.findIndex((s) => !s.done);
  return (
    <div className="space-y-6">
      <h1 className="page-title">{t.setupTitle}</h1>
      <div className="grid gap-6 lg:grid-cols-3">
        <ol className="card space-y-1 p-3 lg:col-span-2">
          {steps.map((s, i) => (
            <li key={s.label} className={`flex items-center justify-between gap-4 rounded-lg p-3 ${i === next ? "bg-emerald-50" : ""}`}>
              <span className="flex items-center gap-3">
                <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-semibold ${s.done ? "bg-emerald-600 text-white" : i === next ? "bg-white text-emerald-800 ring-2 ring-emerald-600" : "bg-slate-100 text-slate-500"}`}>
                  {s.done ? "✓" : i + 1}
                </span>
                <span className={s.done ? "text-slate-500 line-through" : "font-medium"}>{s.label}</span>
              </span>
              {!s.done && <Link href={s.href} className={i === next ? "btn-primary gap-2" : "btn-secondary"}>{t.start}{i === next && <ArrowRightIcon className="h-4 w-4" />}</Link>}
            </li>
          ))}
        </ol>
        {employees === 0 && canManage && (
          <section className="card space-y-2">
            <h2 className="font-medium">{t.sampleTitle}</h2>
            <p className="text-sm text-slate-600">{t.sampleHelp}</p>
            <ActionForm action={addSampleEmployees} submitLabel={t.sampleButton} pendingLabel={dict.company.common.working} submitClassName="btn-secondary">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="companyId" value={companyId} />
            </ActionForm>
          </section>
        )}
      </div>
    </div>
  );
}
