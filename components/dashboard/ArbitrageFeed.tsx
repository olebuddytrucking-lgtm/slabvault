"use client";
import { useState } from "react";
import { Bell, BellRing, ExternalLink, Zap } from "lucide-react";
import { addWatch } from "@/app/actions/watchlist";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { CategoryBadge, ConfidenceBadge, GradeBadge, LockedPanel } from "@/components/dashboard/shared";
import { useAction } from "@/components/dashboard/use-action";
import { useTwa } from "@/components/twa-provider";
import { playSafeHref } from "@/lib/affiliate";
import { ARBITRAGE_MIN_ROI_PCT, ARBITRAGE_MIN_SPREAD, QUOTE_SOURCE_LABELS, VAULT_LABELS } from "@/lib/constants";
import { formatPct, formatUsd } from "@/lib/utils";
import type { ArbitrageOpportunity, TierLimits } from "@/types/database";

const SELL_LINKS: Record<string, string> = {
  courtyard_buyback: "https://courtyard.io",
  psa_offer: "https://www.psacard.com/vault",
  fanatics_comp: "https://www.fanaticscollect.com",
};

function ExitBreakdown({ o }: { o: ArbitrageOpportunity }) {
  return (
    <div className="space-y-1.5">
      <p className="font-semibold">Exit routes (after fees)</p>
      {o.exits.map((e) => (
        <div key={e.source} className="flex justify-between gap-6">
          <span className={e === o.bestExit ? "text-emerald-300" : ""}>{QUOTE_SOURCE_LABELS[e.source]}</span>
          <span className="tabular">
            {formatUsd(e.grossPrice, { whole: true })} − {formatUsd(e.feeAmount, { whole: true })} fees{e.inboundShipping ? ` − ${formatUsd(e.inboundShipping, { whole: true })} ship-in` : ""} = <b>{formatUsd(e.netExit)}</b>
          </span>
        </div>
      ))}
      <p className="border-t border-slate-800 pt-1 text-[10px] text-slate-500">Buy all-in {formatUsd(o.buyAllIn)} (ask {formatUsd(o.buyPrice)} + ship {formatUsd(o.buyShipping)})</p>
    </div>
  );
}

export function ArbitrageFeed({ opportunities, limits, onUpgrade }: { opportunities: ArbitrageOpportunity[]; limits: TierLimits; onUpgrade: () => void }) {
  const twa = useTwa();
  const [showAll, setShowAll] = useState(false);
  const { pending, run } = useAction();
  const qualifying = opportunities.filter((o) => o.qualifies);
  const rows = showAll ? opportunities : qualifying;

  if (!limits.arbitrageScanner) {
    return (
      <LockedPanel
        title={`${qualifying.length} live arbitrage spread${qualifying.length === 1 ? "" : "s"} found`}
        body={twa ? "The real-time arbitrage scanner isn't available on this account." : "The real-time arbitrage scanner compares the cheapest eBay Buy-It-Now against Courtyard / PSA instant buybacks and recent comps — after every fee — and ranks the spreads. Available on the Flipper plan."}
        onUpgrade={onUpgrade}
      />
    );
  }

  const watch = (o: ArbitrageOpportunity) =>
    run(
      () =>
        addWatch({
          cardSpecId: o.cardSpecId,
          minArbitrageSpread: Math.max(ARBITRAGE_MIN_SPREAD, Math.floor(o.netSpread * 0.8)),
          targetMaxBuyPrice: Math.floor(o.buyAllIn),
        }),
      { success: "Price alert added for this spread" },
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-400">
          Showing spreads with net profit &gt; {formatUsd(ARBITRAGE_MIN_SPREAD, { whole: true })} and ROI &gt; {ARBITRAGE_MIN_ROI_PCT}% after seller fees and inbound shipping.
          <span className="ml-1 text-slate-500">HIGH = an instant buyback beats the ask; MEDIUM = recent comps do.</span>
        </p>
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-emerald-500" />
          Include below-threshold ({opportunities.length - qualifying.length})
        </label>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-500">
          No positive spreads right now. The cron job rescans stale cards every 6 hours.
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {rows.map((o) => (
            <div key={o.cardSpecId} className={`rounded-xl border bg-slate-900/70 p-4 ${o.qualifies ? "border-emerald-500/30" : "border-slate-800 opacity-80"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-100">{o.title}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <GradeBadge spec={o.spec} />
                    <CategoryBadge spec={o.spec} />
                    <ConfidenceBadge c={o.confidence} />
                    {o.ownedByUser && <Badge variant="muted">You own one</Badge>}
                    {o.onWatchlist && <Badge variant="vault"><BellRing className="size-3" />Watching</Badge>}
                  </div>
                </div>
                <div className="text-right">
                  <p className="tabular text-xl font-semibold text-emerald-400">+{formatUsd(o.netSpread)}</p>
                  <p className="tabular text-xs text-emerald-300/80">{formatPct(o.roiPct)} ROI</p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg bg-slate-950/60 p-2">
                  <p className="text-slate-500">Buy (eBay BIN)</p>
                  <p className="tabular mt-0.5 font-semibold text-slate-100">{formatUsd(o.buyAllIn)}</p>
                </div>
                <div className="rounded-lg bg-slate-950/60 p-2">
                  <p className="text-slate-500">Best exit</p>
                  <p className="mt-0.5 truncate font-semibold text-slate-100">{QUOTE_SOURCE_LABELS[o.bestExit.source]}</p>
                </div>
                <Tooltip content={<ExitBreakdown o={o} />} className="max-w-96">
                  <div className="w-full cursor-help rounded-lg bg-slate-950/60 p-2">
                    <p className="text-slate-500">Net exit ⓘ</p>
                    <p className="tabular mt-0.5 font-semibold text-amber-300">{formatUsd(o.bestExit.netExit)}</p>
                  </div>
                </Tooltip>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {playSafeHref(o.buyUrl, twa) && (
                  <a href={playSafeHref(o.buyUrl, twa)!} target="_blank" rel={twa ? "noopener noreferrer" : "noopener noreferrer sponsored"}>
                    <Button size="sm"><Zap />Buy on eBay<ExternalLink /></Button>
                  </a>
                )}
                {playSafeHref(SELL_LINKS[o.bestExit.source] ?? "https://www.ebay.com/sl/sell", twa) && (
                <a href={playSafeHref(SELL_LINKS[o.bestExit.source] ?? "https://www.ebay.com/sl/sell", twa)!} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" variant="secondary">Sell via {VAULT_LABELS[o.bestExit.exitVault]}<ExternalLink /></Button>
                </a>
                )}
                <Button size="sm" variant="outline" disabled={pending || o.onWatchlist} onClick={() => watch(o)}>
                  <Bell />{o.onWatchlist ? "Price alert set" : "Set price alert"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
