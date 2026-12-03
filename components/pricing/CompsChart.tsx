"use client";
import { useEffect, useState } from "react";
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import type { PublicComp } from "@/lib/pricing/types";
import { cn, formatUsd } from "@/lib/utils";

const DAY = 86_400_000;
const toTs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fmtDate = (ts: number) => new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Small comps chart: one dot per sale (gold = counted, gray = outside the window, red ring = outlier),
 * with the median line. On narrow screens it starts as a sparkline and expands on tap.
 */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

const axisUsd = (v: number) => {
  const n = Number(v);
  return n >= 100_000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n).toLocaleString("en-US")}`;
};

export function CompsChart({ comps, median, windowDays }: { comps: PublicComp[]; median: number | null; windowDays: number }) {
  const [expanded, setExpanded] = useState(false);
  const wide = useWide();
  const axes = expanded || wide;
  if (comps.length === 0) return null;
  const now = Date.now();
  const points = comps.map((c) => ({ x: toTs(c.date), y: c.price, c }));
  const used = points.filter((p) => p.c.used);
  const outliers = points.filter((p) => p.c.outlier);
  const other = points.filter((p) => !p.c.used && !p.c.outlier);
  const minX = Math.min(now - windowDays * DAY, ...points.map((p) => p.x));

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-2">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className={cn("block w-full text-left", expanded ? "h-44" : "h-16 sm:h-40")}
        aria-label={expanded ? "Collapse sales chart" : "Expand sales chart"}
        aria-expanded={expanded}
      >
        <ResponsiveContainer width="99%" height="100%">
          <ScatterChart margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
            <XAxis type="number" dataKey="x" domain={[minX, now]} tickFormatter={fmtDate} tick={{ fill: "#64748b", fontSize: 10 }} hide={!axes} />
            <YAxis type="number" dataKey="y" domain={["auto", "auto"]} tickFormatter={axisUsd} tick={{ fill: "#64748b", fontSize: 10 }} width={52} hide={!axes} />
            <Tooltip
              cursor={false}
              contentStyle={{ background: "#020617", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }}
              formatter={(v, name) => (name === "y" ? formatUsd(Number(v)) : fmtDate(Number(v)))}
              labelFormatter={() => ""}
            />
            {median != null && <ReferenceLine y={median} stroke="#f59e0b" strokeDasharray="4 3" />}
            <Scatter data={other} fill="#475569" />
            <Scatter data={used} fill="#fbbf24" />
            <Scatter data={outliers} fill="transparent" stroke="#f43f5e" strokeWidth={1.5} />
          </ScatterChart>
        </ResponsiveContainer>
      </button>
      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
        <span><span className="mr-1 inline-block size-2 rounded-full bg-amber-400" />Counted</span>
        {other.length > 0 && <span><span className="mr-1 inline-block size-2 rounded-full bg-slate-600" />Older / not counted</span>}
        {outliers.length > 0 && <span><span className="mr-1 inline-block size-2 rounded-full border border-rose-500" />Outlier (ignored)</span>}
        {median != null && <span className="text-amber-400/80">- - median</span>}
        <span className="sm:hidden">Tap to {expanded ? "shrink" : "expand"}</span>
      </p>
    </div>
  );
}
