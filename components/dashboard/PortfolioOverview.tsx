"use client";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, Landmark, Wallet } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CATEGORY_COLORS } from "@/lib/constants";
import { colorForLocationKey } from "@/lib/custody";
import { cn, formatPct, formatSignedUsd, formatUsd, round2 } from "@/lib/utils";
import { useTwa } from "@/components/twa-provider";
import { hideLockedExitUi } from "@/lib/play-exit-ui";
import type { AllocationSlice, PortfolioHistoryPoint, PortfolioKpis, VaultCode } from "@/types/database";

function Kpi({ label, value, sub, icon: Icon, tone = "default", onClick, className }: { label: string; value: string; sub?: React.ReactNode; icon: React.ElementType; tone?: "default" | "gain" | "loss" | "vault"; onClick?: () => void; className?: string }) {
  return (
    <Card className={cn("relative overflow-hidden", onClick && "cursor-pointer transition-colors hover:border-slate-600", className)} onClick={onClick}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
          <Icon className={cn("size-4", tone === "gain" ? "text-emerald-400" : tone === "loss" ? "text-rose-400" : tone === "vault" ? "text-amber-400" : "text-slate-500")} />
        </div>
        <p className={cn("tabular mt-2 text-2xl font-semibold tracking-tight", tone === "gain" ? "text-emerald-400" : tone === "loss" ? "text-rose-400" : "text-slate-50")}>{value}</p>
        {sub && <div className="mt-1 text-xs leading-snug text-slate-400 break-words">{sub}</div>}
      </CardContent>
    </Card>
  );
}

const tooltipStyle = { background: "#020617", border: "1px solid #334155", borderRadius: 8, fontSize: 12, color: "#e2e8f0" };

export function PortfolioOverview({
  kpis,
  history,
  byVault,
  byCategory,
  exitOptimizer = false,
}: {
  kpis: PortfolioKpis;
  history: PortfolioHistoryPoint[];
  byVault: AllocationSlice[];
  byCategory: AllocationSlice[];
  exitOptimizer?: boolean;
}) {
  const hideLocked = hideLockedExitUi(useTwa(), exitOptimizer);
  const pnlTone = kpis.unrealizedPnl >= 0 ? "gain" : "loss";
  const first = history[0];
  const last = history[history.length - 1];
  const change30 = first && last && first.gross > 0 ? ((last.gross - first.gross) / first.gross) * 100 : 0;
  const feeDrag = kpis.totalGross - kpis.totalNet;
  // Keep this figure consistent with the whole-dollar uplift shown on "If you sold today" ($4,842.31 + $237 = $5,079.31).
  const displayedBestExit = round2(kpis.totalNet + Math.round(kpis.optimizerUpliftTotal));
  const catTotal = byCategory.reduce((s, c) => s + c.value, 0);

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total value" value={formatUsd(kpis.totalGross, { compact: true })} icon={Wallet} sub={<span>{kpis.slabCount} slabs · <span className={change30 >= 0 ? "text-emerald-400" : "text-rose-400"}>{formatPct(change30)} 30d</span></span>} />
        <Kpi label="If you sold today" value={formatUsd(kpis.totalNet, { compact: true })} icon={Landmark} tone="vault" sub={<span>−{formatUsd(feeDrag, { whole: true })} vault fees{!hideLocked && kpis.optimizerUpliftTotal > 0 && <><br /><span className="text-emerald-400">+{formatUsd(kpis.optimizerUpliftTotal, { whole: true })} if you sell where it nets the most</span></>}</span>} />
        <Kpi label="Unrealized P&L" value={formatSignedUsd(kpis.unrealizedPnl)} icon={kpis.unrealizedPnl >= 0 ? ArrowUpRight : ArrowDownRight} tone={pnlTone} sub={<span>{formatPct(kpis.unrealizedPnlPct)} on {formatUsd(kpis.totalCost, { whole: true })} basis (net of fees)</span>} className={hideLocked ? "col-span-2" : undefined} />
        {!hideLocked && <Kpi label="Best place to sell" value={formatUsd(displayedBestExit, { compact: true })} icon={Landmark} tone="gain" sub={kpis.optimizerUpliftTotal > 0 ? (kpis.bestExitLabel ? `Nets the most at ${kpis.bestExitLabel}` : "If you sell where it nets the most") : "Your current vaults already net the most"} />}
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2">
          <CardHeader>
            <CardTitle>30-day portfolio value</CardTitle>
            <CardDescription>Gross vs. take-home if you sold today</CardDescription>
          </CardHeader>
          <CardContent className="h-64 min-h-64 flex-1 pl-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gGross" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gNet" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={(v: number) => formatUsd(v, { compact: true, whole: true })} width={64} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatUsd(Number(v))} labelStyle={{ color: "#94a3b8" }} />
                <Area type="monotone" dataKey="gross" name="Gross" stroke="#10b981" strokeWidth={2} fill="url(#gGross)" />
                <Area type="monotone" dataKey="net" name="If you sold today" stroke="#f59e0b" strokeWidth={1.5} fill="url(#gNet)" />
                <Area type="stepAfter" dataKey="cost" name="Cost basis" stroke="#64748b" strokeDasharray="4 4" strokeWidth={1} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Vault allocation</CardTitle>
            <CardDescription>Gross value by custody location</CardDescription>
          </CardHeader>
          <CardContent>
            {byVault.length === 0 ? (
              <p className="py-16 text-center text-sm text-slate-500">No slabs yet</p>
            ) : (
              <>
                <div className="relative h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={byVault} dataKey="value" nameKey="label" innerRadius={48} outerRadius={70} paddingAngle={2} stroke="none">
                        {byVault.map((s) => (
                          <Cell key={s.key} fill={colorForLocationKey(s.key)} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatUsd(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">Vaults</span>
                    <span className="text-lg font-semibold text-slate-100">{byVault.length}</span>
                  </div>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {byVault.map((s) => (
                    <li key={s.key} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-slate-300">
                        <span className="size-2.5 rounded-sm" style={{ background: colorForLocationKey(s.key) }} />
                        {s.label} <span className="text-slate-500">({s.count})</span>
                      </span>
                      <span className="tabular text-slate-200">{formatUsd(s.value, { whole: true })}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4">
                  <p className="mb-1.5 text-[11px] uppercase tracking-wider text-slate-500">Category</p>
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
                    {byCategory.map((c) => (
                      <div key={c.key} style={{ width: `${catTotal ? (c.value / catTotal) * 100 : 0}%`, background: CATEGORY_COLORS[c.key as "sports" | "tcg"] }} />
                    ))}
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs text-slate-400">
                    {byCategory.map((c) => (
                      <span key={c.key}>
                        <span style={{ color: CATEGORY_COLORS[c.key as "sports" | "tcg"] }}>●</span> {c.label} {catTotal ? Math.round((c.value / catTotal) * 100) : 0}%
                      </span>
                    ))}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
