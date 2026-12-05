"use client";
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Flag, Loader2, Plus, Trash2, Users } from "lucide-react";
import { addManualComp, deleteManualComp, getSlabPricing, reportManualComp } from "@/app/actions/pricing";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useAction } from "@/components/dashboard/use-action";
import { ConfidenceChip } from "@/components/pricing/ConfidenceChip";
import { CompsChart } from "@/components/pricing/CompsChart";
import { NOT_ENOUGH_SALES, valueLabel, valueSubline } from "@/lib/pricing/fairValue";
import { MIN_COLLECTORS_FOR_SHARED_VALUE } from "@/config/pricing-pool";
import type { SlabPricing } from "@/lib/pricing/types";
import { formatUsd } from "@/lib/utils";
import { VALUE_SOURCE_SENTENCE_SHARED } from "@/lib/value-source";
import { MAX_SALE_AGE_DAYS } from "@/config/pricing-pool";

const SALES_PREVIEW_ROWS = 4;

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const SHARED_COMPS_NOTE =
  "Sales you add are shared anonymously to compute values for everyone with this exact card, grade and grader. Others see the price and date only, never who added it or your link.";

export function SlabPricingPanel({ slabId, gradeLabel }: { slabId: string; gradeLabel: string }) {
  const [data, setData] = useState<SlabPricing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [price, setPrice] = useState("");
  const [date, setDate] = useState(todayIso());
  const [url, setUrl] = useState("");
  const act = useAction();

  const load = useCallback(async () => {
    setLoading(true);
    const res = await getSlabPricing(slabId);
    if (res.ok) {
      setData(res.data);
      setError(null);
    } else setError(res.error);
    setLoading(false);
  }, [slabId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = () =>
    act.run(() => addManualComp({ slabId, price: Number(price), date, url: url || undefined }), {
      success: "Sale added",
      onSuccess: () => {
        setPrice("");
        setUrl("");
        setAdding(false);
        void load();
      },
    });

  const remove = (id: string) => {
    if (!confirm("Delete this sale you added? It will stop counting toward the value.")) return;
    act.run(() => deleteManualComp(id), { success: "Sale deleted", onSuccess: () => void load() });
  };

  const report = (id: string) => {
    if (!confirm("Report this sale as wrong or fake? We'll review it. The person who added it isn't told who reported it.")) return;
    act.run(() => reportManualComp({ compId: id }), {
      success: (d) => (d.hidden ? "Thanks. Enough people reported this sale that it's now hidden from values while we review it." : "Thanks. We'll review that sale."),
      onSuccess: () => void load(),
    });
  };

  if (loading && !data) {
    return (
      <section className="rounded-lg border border-slate-800 p-3 text-xs text-slate-400">
        <Loader2 className="mr-1 inline size-3 animate-spin" />Loading recent sales…
      </section>
    );
  }
  if (error) return <section className="rounded-lg border border-slate-800 p-3 text-xs text-rose-300">{error}</section>;
  if (!data) return null;
  if (!data.available) {
    return (
      <section className="rounded-lg border border-slate-800 p-3 text-xs text-slate-400">
        Sales-based values are being switched on. Your value and cost basis are shown until then.
      </section>
    );
  }

  const mine = data.comps.filter((c) => c.mine);
  const rows = [...data.comps].reverse();
  const visibleRows = showAll ? rows : rows.slice(0, SALES_PREVIEW_ROWS);
  const medianForChart = data.basis === "sales" || data.basis === "own_sales" ? data.value : null;

  return (
    <section className="space-y-3 rounded-lg border border-amber-500/25 bg-amber-500/[0.03] p-3" aria-labelledby="pricing-h">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p id="pricing-h" className="text-[11px] uppercase tracking-wider text-slate-500">{valueLabel(data)} · {gradeLabel}</p>
          <p className="tabular mt-0.5 text-xl font-semibold text-amber-200">{data.value != null ? formatUsd(data.value) : "—"}</p>
          <p className="text-xs text-slate-400">{valueSubline(data)}</p>
          {data.basis === "own_sales" && <p className="text-xs text-slate-500">Only you see this. Others see &ldquo;{NOT_ENOUGH_SALES}&rdquo; until {MIN_COLLECTORS_FOR_SHARED_VALUE} different collectors have sales of this card and grade.</p>}
          {data.basis === "sales" && data.myValue != null && <p className="text-xs text-slate-500">Your value: {formatUsd(data.myValue)}</p>}
        </div>
        <ConfidenceChip confidence={data.confidence} />
      </div>

      {data.cardKey == null && (
        <p className="rounded-md border border-slate-800 bg-slate-950/50 p-2 text-xs text-slate-400">
          Add the card number to see a sales-based value. Sales are matched by year, set, card number and variant, so a blank number could mix up different players.
        </p>
      )}

      {data.cardKey != null && (
        <>
          <CompsChart comps={data.comps} median={medianForChart} windowDays={data.windowDays} />
          {data.comps.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-slate-800">
             <div className={showAll ? "max-h-80 overflow-y-auto" : ""} data-testid="sales-list">
              <table className="w-full text-xs">
                <caption className="sr-only">Recent sales of this card, grade and grader</caption>
                <tbody className="divide-y divide-slate-800">
                  {visibleRows.map((c) => (
                    <tr key={c.id} className={c.used ? "" : "opacity-60"}>
                      <td className="p-2 text-slate-400">{new Date(`${c.date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: "UTC" })}</td>
                      <td className="p-2 text-slate-300">
                        {c.source === "manual" ? "Entered sale" : "Sale"}
                        {c.mine && <span className="ml-1 rounded bg-slate-800 px-1 text-[10px] text-slate-300">You</span>}
                        {c.outlier && <span className="ml-1 text-[10px] text-rose-300">outlier, ignored</span>}
                        {c.hidden && <span className="ml-1 text-[10px] text-amber-300">{c.hidden === "removed" ? "removed after review" : "hidden while we review it"}</span>}
                        {!c.used && !c.outlier && !c.hidden && <span className="ml-1 text-[10px] text-slate-500">not counted</span>}
                      </td>
                      <td className="tabular p-2 text-right text-slate-100">{formatUsd(c.price)}</td>
                      <td className="w-16 p-1 text-right">
                        {c.url && (
                          <a href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="mr-1 inline-flex size-8 items-center justify-center text-sky-400" aria-label="Open your sale link">
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                        {c.reportable && (
                          <button onClick={() => report(c.id)} disabled={act.pending} className="inline-flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-amber-500/10 hover:text-amber-300" aria-label="Report this sale" title="Report this sale">
                            <Flag className="size-3.5" />
                          </button>
                        )}
                        {c.mine && (
                          <button onClick={() => remove(c.id)} disabled={act.pending} className="inline-flex size-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" aria-label="Delete this sale you added">
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
             </div>
              {rows.length > SALES_PREVIEW_ROWS && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className="w-full border-t border-slate-800 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/5" aria-expanded={showAll}>
                  {showAll ? "Show fewer" : `Show all ${rows.length} sales`}
                </button>
              )}
            </div>
          )}

          {!adding ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                {mine.length > 0 ? `You've added ${mine.length} sale${mine.length === 1 ? "" : "s"} here. ` : ""}{VALUE_SOURCE_SENTENCE_SHARED} Only sales from the last {MAX_SALE_AGE_DAYS} days count.
              </p>
              <Button size="sm" variant="secondary" className="h-10" onClick={() => setAdding(true)}><Plus />Add a sale</Button>
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
              <p className="text-xs font-medium text-slate-200">Add a sold price for this exact card in {gradeLabel}</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="comp-price">Sold for ($)</Label>
                  <Input id="comp-price" className="h-11" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0.00" value={price} onChange={(e) => setPrice(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="comp-date">Sale date</Label>
                  <Input id="comp-date" className="h-11" type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
                <div className="col-span-2">
                  <Label htmlFor="comp-url">Link to the sale (optional, only you see it)</Label>
                  <Input id="comp-url" className="h-11" type="url" inputMode="url" placeholder="https://" maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} />
                </div>
              </div>
              <p className="flex items-start gap-1.5 text-[11px] leading-4 text-slate-400"><Users className="mt-0.5 size-3 shrink-0" />{SHARED_COMPS_NOTE}</p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" className="h-10" onClick={() => setAdding(false)}>Cancel</Button>
                <Button size="sm" className="h-10" disabled={!price || Number(price) <= 0 || !date || act.pending} onClick={submit}>
                  {act.pending ? <Loader2 className="animate-spin" /> : <Plus />}Add sale
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
