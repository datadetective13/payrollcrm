"use client";
import { useState } from "react";

export type CostPoint = { label: string; value: number; display: string; detail: { label: string; value: string }[] };

/**
 * Monthly payroll cost: one series, so one colour and no legend. The latest bar is
 * labelled; hover or focus a bar for its breakdown; the table view carries every value.
 */
export function CostChart({ lang, points, title, tableLabel, chartLabel, monthLabel, valueLabel }: {
  lang: string; points: CostPoint[]; title: string; tableLabel: string; chartLabel: string; monthLabel: string; valueLabel: string;
}) {
  const compact = (n: number) => new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-CA", { style: "currency", currency: "CAD", notation: "compact", maximumFractionDigits: 1 }).format(n);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 560, H = 220, padL = 52, padR = 12, padT = 24, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const max = Math.max(1, ...points.map((p) => p.value));
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const slot = plotW / points.length;
  const barW = Math.min(44, slot * 0.5);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const lastIdx = points.length - 1;

  return (
    <figure className="space-y-2">
      <div className="flex items-center justify-between">
        <figcaption className="font-medium">{title}</figcaption>
        <button type="button" onClick={() => setTable((t) => !t)} className="text-xs text-slate-500 underline-offset-2 hover:underline">{table ? chartLabel : tableLabel}</button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500"><tr><th className="py-1 font-normal">{monthLabel}</th><th className="text-right font-normal">{valueLabel}</th></tr></thead>
          <tbody className="divide-y">{points.map((p) => <tr key={p.label}><td className="py-1">{p.label}</td><td className="text-right tabular-nums">{p.display}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={title}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
                <text x={padL - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-slate-500 text-[11px]">{compact(t)}</text>
              </g>
            ))}
            {points.map((p, i) => {
              const cx = padL + slot * i + slot / 2;
              const h = Math.max(0, y(0) - y(p.value));
              const r = Math.min(4, h);
              const x0 = cx - barW / 2, x1 = cx + barW / 2, yb = y(0), yt = yb - h;
              const d = h > 0 ? `M${x0},${yb} V${yt + r} Q${x0},${yt} ${x0 + r},${yt} H${x1 - r} Q${x1},${yt} ${x1},${yt + r} V${yb} Z` : "";
              const dim = hover !== null && hover !== i;
              return (
                <g key={p.label}>
                  {d && <path d={d} fill="#047857" opacity={dim ? 0.45 : 1} />}
                  <text x={cx} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[11px]">{p.label}</text>
                  {i === lastIdx && h > 0 && <text x={cx} y={yt - 6} textAnchor="middle" className="fill-slate-800 text-[11px] font-semibold">{compact(p.value)}</text>}
                  {/* Hit target: the whole column, bigger than the bar. */}
                  <rect
                    x={padL + slot * i} y={padT} width={slot} height={plotH} fill="transparent" tabIndex={0}
                    aria-label={`${p.label}: ${p.display}`}
                    onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                    className="cursor-default outline-none"
                  />
                </g>
              );
            })}
          </svg>
          {hover !== null && points[hover] && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-48 -translate-x-1/2 rounded-lg border bg-white p-3 text-xs shadow-lg"
              style={{ left: `${((padL + slot * hover + slot / 2) / W) * 100}%` }}
            >
              <p className="font-semibold text-slate-900">{points[hover].label}</p>
              <p className="mt-1 flex justify-between"><span className="text-slate-500">{valueLabel}</span><span className="font-medium tabular-nums">{points[hover].display}</span></p>
              {points[hover].detail.map((d) => (
                <p key={d.label} className="flex justify-between"><span className="text-slate-500">{d.label}</span><span className="tabular-nums">{d.value}</span></p>
              ))}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}
