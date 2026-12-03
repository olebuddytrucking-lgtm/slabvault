"use client";
import { useState } from "react";
import { BellPlus, BellRing, ExternalLink, Lock, Trash2 } from "lucide-react";
import { addWatch, removeWatch } from "@/app/actions/watchlist";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { GradeBadge } from "@/components/dashboard/shared";
import { useAction } from "@/components/dashboard/use-action";
import { useTwa } from "@/components/twa-provider";
import { playSafeHref } from "@/lib/affiliate";
import { formatUsd } from "@/lib/utils";
import type { TierLimits, WatchlistItem } from "@/types/database";

export function WatchlistPanel({ items, specs, limits }: { items: WatchlistItem[]; specs: { id: string; title: string }[]; limits: TierLimits }) {
  const twa = useTwa();
  const [specId, setSpecId] = useState("");
  const [target, setTarget] = useState("");
  const [spread, setSpread] = useState("");
  const { pending, run } = useAction();
  const full = items.length >= limits.maxWatchlist;

  const submit = () =>
    run(
      () =>
        addWatch({
          cardSpecId: specId,
          targetMaxBuyPrice: target ? Number(target) : undefined,
          minArbitrageSpread: spread ? Number(spread) : undefined,
        }),
      {
        success: "Price alert saved",
        onSuccess: () => {
          setSpecId("");
          setTarget("");
          setSpread("");
        },
      },
    );

  return (
    <div className="space-y-3">
    <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs leading-5 text-slate-400">
      <strong className="text-slate-200">What the watchlist tracks:</strong> each price alert follows one card (a specific card and grade) that you don&apos;t own yet. Set a
      target buy price and the price alert fires when the lowest eBay Buy-It-Now price plus shipping is at or below it.
      {!twa && " On Flipper you can also set a price alert on a minimum net arbitrage spread."} Prices are checked once a day and you get an email when a price alert fires. <span className="text-sky-300">Coming soon:</span> price alerts start
      firing once live eBay comps are switched on; until then you can set them up and they&apos;ll be ready.
    </p>
    <div className="grid gap-3 lg:grid-cols-3">
      <Card className="lg:col-span-1">
        <CardHeader>
          <CardTitle>New price alert</CardTitle>
          <CardDescription>
            Track cards you don&apos;t own yet. {Number.isFinite(limits.maxWatchlist) ? `${items.length}/${limits.maxWatchlist} used.` : "Unlimited price alerts."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="w-spec">Card</Label>
            <Select id="w-spec" value={specId} onChange={(e) => setSpecId(e.target.value)}>
              <option value="">Select a tracked card…</option>
              {specs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </Select>
            <p className="mt-1 text-[11px] text-slate-500">Cards appear here once anyone imports them (shared catalog).</p>
          </div>
          <div>
            <Label htmlFor="w-target">Alert when ask ≤ ($)</Label>
            <Input id="w-target" type="number" min="1" step="1" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 1200" />
          </div>
          <div>
            <Label htmlFor="w-spread" className="flex items-center gap-1">
              Alert when net spread ≥ ($) {!limits.spreadAlerts && <Lock className="size-3 text-amber-400" />}
            </Label>
            <Input id="w-spread" type="number" min="1" step="1" inputMode="decimal" value={spread} onChange={(e) => setSpread(e.target.value)} placeholder={limits.spreadAlerts ? "e.g. 50" : (twa ? "Not available" : "Flipper plan")} disabled={!limits.spreadAlerts} />
          </div>
          <Button className="w-full" onClick={submit} disabled={!specId || (!target && !spread) || pending || full}>
            <BellPlus />{full ? "Limit reached" : "Save price alert"}
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-2 lg:col-span-2">
        {items.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-500">No price alerts yet.</p>
        ) : (
          items.map((w) => (
            <div key={w.id} className={`flex flex-col gap-3 rounded-xl border bg-slate-900/70 p-3 sm:flex-row sm:items-center ${w.isTriggered ? "border-emerald-500/40" : "border-slate-800"}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-100">{w.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                  <GradeBadge spec={w.spec} />
                  {w.isTriggered && <Badge variant="gain"><BellRing className="size-3" />Triggered</Badge>}
                  {w.target_max_buy_price != null && <Badge variant="muted">Ask ≤ {formatUsd(w.target_max_buy_price, { whole: true })}</Badge>}
                  {w.min_arbitrage_spread != null && <Badge variant="muted">Spread ≥ {formatUsd(w.min_arbitrage_spread, { whole: true })}</Badge>}
                  {w.last_triggered_at && <span className="text-slate-500">last fired {new Date(w.last_triggered_at).toLocaleDateString()}</span>}
                </div>
              </div>
              <div className="flex items-center gap-4 text-right text-xs">
                <div>
                  <p className="text-slate-500">Lowest ask</p>
                  <p className="tabular font-semibold text-slate-100">{w.lowestAsk != null ? formatUsd(w.lowestAsk) : "—"}</p>
                </div>
                <div>
                  <p className="text-slate-500">Net spread</p>
                  <p className={`tabular font-semibold ${w.currentSpread && w.currentSpread > 0 ? "text-emerald-400" : "text-slate-400"}`}>{w.currentSpread != null ? formatUsd(w.currentSpread) : "—"}</p>
                </div>
                {playSafeHref(w.lowestAskUrl, twa) && (
                  <a href={playSafeHref(w.lowestAskUrl, twa)!} target="_blank" rel={twa ? "noopener noreferrer" : "noopener noreferrer sponsored"}>
                    <Button size="icon" variant="ghost" title="Open listing"><ExternalLink /></Button>
                  </a>
                )}
                <Button size="icon" variant="ghost" title="Remove price alert" disabled={pending} onClick={() => run(() => removeWatch(w.id), { success: "Price alert removed" })}>
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
    </div>
  );
}
