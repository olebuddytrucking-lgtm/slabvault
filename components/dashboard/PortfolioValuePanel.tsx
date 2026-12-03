"use client";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { colorForLocationKey } from "@/lib/custody";
import { addDays, seriesChange } from "@/lib/portfolio-math";
import { cn, formatPct, formatSignedUsd, formatUsd } from "@/lib/utils";
import type { DashboardData, SnapshotPoint } from "@/types/database";

const RANGES = [
  { key: "30", label: "30D", days: 30 },
  { key: "90", label: "90D", days: 90 },
  { key: "365", label: "1Y", days: 365 },
  { key: "all", label: "All", days: 0 },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

const tooltipStyle = { background: "#020617", border: "1px solid #334155", borderRadius: 8, fontSize: 12, color: "#e2e8f0" };
const tone = (n: number) => (n > 0.004 ? "text-emerald-400" : n < -0.004 ? "text-rose-400" : "text-slate-300");

function filterRange(points: SnapshotPoint[], days: number): SnapshotPoint[] {
  if (!days || points.length === 0) return points;
  const last = points[points.length - 1]!.date;
  const cutoff = addDays(last, -(days - 1));
  return points.filter((p) => p.date >= cutoff);
}

/** Portfolio dashboard: value now, gain/loss vs cost, breakdown by location, value over time (daily snapshots). */
export function PortfolioValuePanel({ grossGain, locations, snapshots }: Pick<DashboardData, "grossGain" | "locations" | "snapshots">) {
  const [range, setRange] = useState<RangeKey>("90");
  const days = RANGES.find((r) => r.key === range)?.days ?? 0;
  const points = useMemo(() => filterRange(snapshots.points, days), [snapshots.points, days]);
  const change = seriesChange(points);
  const hasHistory = snapshots.points.length >= 2;

  return (
    <div className="grid gap-3 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>Value over time</CardTitle>
              <CardDescription>
                {hasHistory
                  ? "One snapshot a day of your whole collection's value"
                  : snapshots.available
                    ? "Daily snapshots have started. The chart fills in as days go by."
                    : "Daily tracking starts once it's switched on. Today's value is shown below."}
              </CardDescription>
            </div>
            {hasHistory && (
              <div role="tablist" aria-label="Chart range" className="inline-flex gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1">
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    role="tab"
                    aria-selected={range === r.key}
                    onClick={() => setRange(r.key)}
                    className={cn("h-12 min-w-12 rounded-md px-3 text-sm font-medium", range === r.key ? "bg-slate-800 text-slate-50" : "text-slate-400 hover:text-slate-200")}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Value now</p>
              <p className="tabular text-2xl font-semibold text-slate-50">{formatUsd(grossGain.value)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Gain / loss vs cost</p>
              <p className={cn("tabular text-lg font-semibold", tone(grossGain.gain))}>
                {formatSignedUsd(grossGain.gain)} <span className="text-sm opacity-80">({formatPct(grossGain.gainPct)})</span>
              </p>
              <p className="text-[11px] text-slate-500">on {formatUsd(grossGain.cost)} paid · before selling fees</p>
            </div>
            {hasHistory && (
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-500">Change this range</p>
                <p className={cn("tabular text-lg font-semibold", tone(change.abs))}>
                  {formatSignedUsd(change.abs)} <span className="text-sm opacity-80">({formatPct(change.pct)})</span>
                </p>
              </div>
            )}
          </div>
          {hasHistory ? (
            <div className="h-56 min-h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gSnap" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={(v: number) => formatUsd(v, { compact: true, whole: true })} width={64} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatUsd(Number(v))} labelStyle={{ color: "#94a3b8" }} />
                  <Area type="monotone" dataKey="value" name="Value" stroke="#10b981" strokeWidth={2} fill="url(#gSnap)" />
                  <Area type="stepAfter" dataKey="cost" name="Cost basis" stroke="#64748b" strokeDasharray="4 4" strokeWidth={1} fill="transparent" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">
              The 30-day chart above estimates history from market prices. Your own day-by-day history appears here after two daily snapshots.
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>By location</CardTitle>
          <CardDescription>Value vs what you paid, per vault</CardDescription>
        </CardHeader>
        <CardContent>
          {locations.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No slabs yet</p>
          ) : (
            <ul className="space-y-3">
              {locations.map((l) => (
                <li key={l.key}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2 text-slate-200">
                      <span className="size-2.5 shrink-0 rounded-sm" style={{ background: colorForLocationKey(l.key) }} />
                      <span className="truncate">{l.label}</span>
                      <span className="text-xs text-slate-500">({l.count})</span>
                    </span>
                    <span className="tabular font-medium text-slate-100">{formatUsd(l.value, { whole: true })}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, l.share)}%`, background: colorForLocationKey(l.key) }} />
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                    <span>Paid {formatUsd(l.cost, { whole: true })} · {Math.round(l.share)}% of total</span>
                    <span className={cn("tabular", tone(l.gain))}>{formatSignedUsd(l.gain)} ({formatPct(l.gainPct)})</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
