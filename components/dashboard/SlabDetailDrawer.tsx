"use client";
import { useEffect, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check, ExternalLink, Lock, RefreshCw, Save, Trash2 } from "lucide-react";
import { deleteSlab, deleteSlabNote, refreshCardQuotes, updateSlab } from "@/app/actions/slabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { CategoryBadge, GradeBadge, PnlBadge, VaultBadge } from "@/components/dashboard/shared";
import { useAction } from "@/components/dashboard/use-action";
import { useTwa } from "@/components/twa-provider";
import { hideLockedExitUi, visibleExitOptions } from "@/lib/play-exit-ui";
import { playSafeHref } from "@/lib/affiliate";
import { verifyLink } from "@/lib/certs/verify";
import { SlabPricingPanel } from "@/components/pricing/SlabPricingPanel";
import { ConfidenceChip } from "@/components/pricing/ConfidenceChip";
import { LocationPicker } from "@/components/dashboard/LocationPicker";
import { FEES_UNKNOWN_LABEL, custodyInputForSlab, locationKeyLoose, type CustodyInput } from "@/lib/custody";
import { QUOTE_SOURCE_LABELS } from "@/lib/constants";
import { cn, formatGrade, formatPct, formatUsd } from "@/lib/utils";
import type { EnrichedSlab, MarketQuote, TierLimits } from "@/types/database";


function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "gain" | "loss" | "vault" }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
      <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className={cn("tabular mt-0.5 text-sm font-semibold", tone === "gain" ? "text-emerald-400" : tone === "loss" ? "text-rose-400" : tone === "vault" ? "text-amber-300" : "text-slate-100")}>{value}</p>
    </div>
  );
}

export function SlabDetailDrawer({
  slab,
  quotes,
  limits,
  usedKeys = [],
  onClose,
  onUpgrade,
}: {
  slab: EnrichedSlab | null;
  quotes: MarketQuote[];
  limits: TierLimits;
  usedKeys?: string[];
  onClose: () => void;
  onUpgrade: () => void;
}) {
  const twa = useTwa();
  const [side, setSide] = useState<"front" | "back">("front");
  const [custody, setCustody] = useState<CustodyInput>({ platform: "physical" });
  const [sellerPct, setSellerPct] = useState("");
  const [flatFee, setFlatFee] = useState("");
  const [shipFee, setShipFee] = useState("");
  const [withdrawFee, setWithdrawFee] = useState("");
  const [cost, setCost] = useState("");
  const [myValue, setMyValue] = useState("");
  const { pending, run } = useAction();

  useEffect(() => {
    if (!slab) return;
    setSide("front");
    setCustody(custodyInputForSlab(slab, slab.custody));
    setCost(String(slab.cost_basis));
    setMyValue(slab.my_value == null ? "" : String(slab.my_value));
    const ov = slab.feeOverride;
    setSellerPct(ov?.seller_fee_pct == null ? "" : String(ov.seller_fee_pct));
    setFlatFee(ov?.flat_fee == null ? "" : String(ov.flat_fee));
    setShipFee(ov?.shipping_deduction == null ? "" : String(ov.shipping_deduction));
    setWithdrawFee(ov?.withdrawal_fee == null ? "" : String(ov.withdrawal_fee));
  }, [slab]);

  if (!slab) return null;
  const v = slab.valuation;
  const spec = slab.spec;
  const img = side === "front" ? slab.front_image_url : slab.back_image_url;
  const compSeries = [...quotes]
    .filter((q) => q.source === "ebay_median_comp")
    .reverse()
    .map((q) => ({ date: q.recorded_at.slice(5, 10), price: q.price }));
  const popPctHigher = spec.pop_count != null && spec.pop_higher != null && spec.pop_count + spec.pop_higher > 0 ? (spec.pop_higher / (spec.pop_count + spec.pop_higher)) * 100 : null;
  const savedMyValue = slab.my_value == null ? "" : String(slab.my_value);
  const savedKey = slab.displayLocationKey ?? slab.vault_location;
  const dirty = locationKeyLoose(custody) !== savedKey || Number(cost) !== slab.cost_basis || myValue !== savedMyValue || sellerPct !== (slab.feeOverride?.seller_fee_pct == null ? "" : String(slab.feeOverride.seller_fee_pct)) || flatFee !== (slab.feeOverride?.flat_fee == null ? "" : String(slab.feeOverride.flat_fee)) || shipFee !== (slab.feeOverride?.shipping_deduction == null ? "" : String(slab.feeOverride.shipping_deduction)) || withdrawFee !== (slab.feeOverride?.withdrawal_fee == null ? "" : String(slab.feeOverride.withdrawal_fee));

  return (
    <Sheet
      open
      onClose={onClose}
      title={slab.title}
      description={
        <div className="flex flex-wrap items-center gap-1">
          <GradeBadge spec={spec} />
          <CategoryBadge spec={spec} />
          <VaultBadge vault={slab.vault_location} label={slab.displayLocationLabel} />
          <span className="ml-1 text-slate-500">Cert #{slab.cert_number}</span>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Images + headline numbers */}
        <div className="grid grid-cols-[140px_1fr] gap-4">
          <div>
            <div className="flex aspect-[3/5] items-center justify-center overflow-hidden rounded-lg border border-slate-700 bg-slate-800">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt={`${slab.title} ${side}`} className="h-full w-full object-contain" />
              ) : (
                <span className="text-xs text-slate-500">No image</span>
              )}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1">
              {(["front", "back"] as const).map((s) => (
                <button key={s} onClick={() => setSide(s)} className={cn("rounded-md py-1 text-xs capitalize", side === s ? "bg-slate-700 text-slate-100" : "text-slate-400 hover:bg-slate-800")}>{s}</button>
              ))}
            </div>
            {(() => {
              const vl = verifyLink(slab.grader, slab.cert_number);
              return (
                <a href={vl.url} target="_blank" rel="noopener noreferrer" className="mt-2 flex min-h-8 items-center justify-center gap-1 text-center text-xs text-sky-400 hover:underline">
                  {vl.label} <ExternalLink className="size-3 shrink-0" />
                </a>
              );
            })()}
          </div>
          <div className="grid grid-cols-2 content-start gap-2">
            <Stat
              label={slab.valuation.valueSource === "sales" ? "Sales-based value" : slab.valuation.valueSource === "own_sales" ? "Your sales only" : slab.valuation.valueSource === "my_value" ? "Your value" : slab.valuation.valueSource === "cost_basis" ? "Value (cost basis)" : "Value (listings)"}
              value={<span className="flex flex-wrap items-center gap-1">{formatUsd(v.grossValue)}{slab.pricing && <ConfidenceChip short confidence={slab.pricing.confidence} className="text-[10px]" />}</span>}
            />
            <Stat label="Net here" value={v.feesKnown === false ? FEES_UNKNOWN_LABEL : formatUsd(v.netInCurrentVault.netPayout)} tone="vault" />
            <Stat label="Cost basis" value={formatUsd(slab.cost_basis)} />
            <Stat label="P&L (net)" value={<PnlBadge value={v.unrealizedPnl} pct={v.unrealizedPnlPct} />} />
            <div className="col-span-2 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">Pop report ({spec.grader} {spec.grade || "Auth"})</p>
              {spec.pop_count == null ? (
                <p className="mt-1 text-xs text-slate-400">Not provided by the PSA Public API — add from the PSA Pop Report or an aggregator.</p>
              ) : (
                <div className="mt-1 flex items-end justify-between gap-2">
                  <div>
                    <p className="tabular text-sm font-semibold text-slate-100">{spec.pop_count.toLocaleString()} <span className="text-xs font-normal text-slate-400">at grade</span></p>
                    <p className="tabular text-xs text-slate-400">{(spec.pop_higher ?? 0).toLocaleString()} graded higher</p>
                  </div>
                  {popPctHigher != null && <Badge variant={popPctHigher === 0 ? "gain" : "default"}>{popPctHigher === 0 ? "Top pop" : `${popPctHigher.toFixed(1)}% higher`}</Badge>}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Grade-isolated sales value, confidence, comps chart, add a sale */}
        <SlabPricingPanel key={slab.id} slabId={slab.id} gradeLabel={`${spec.grader} ${formatGrade(Number(spec.grade))}`} />

        {/* Vault-by-vault payout comparison */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Vault-by-vault net payout</h3>
            {v.exit.shouldMove && limits.exitOptimizer && <Badge variant="gain">Move to {v.exit.best.displayName}: +{formatUsd(v.exit.upliftVsCurrent)}</Badge>}
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-950/60 text-left text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="p-2">Platform</th>
                  <th className="p-2 text-right">Fee</th>
                  <th className="p-2 text-right">Ship/flat</th>
                  <th className="p-2 text-right">Transfer</th>
                  <th className="p-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {visibleExitOptions(v.exit.options, twa, limits.exitOptimizer).map((o, i) => {
                  const locked = !limits.exitOptimizer && !o.isCurrent;
                  if (hideLockedExitUi(twa, limits.exitOptimizer) && locked) return null;
                  return (
                    <tr key={o.vaultCode} className={cn(o.isCurrent && "bg-amber-500/5", i === 0 && !locked && "bg-emerald-500/5")}>
                      <td className="p-2 text-slate-200">
                        {o.displayName}
                        {o.isCurrent && <span className="ml-1 text-[10px] text-amber-400">current</span>}
                        {i === 0 && !locked && <Check className="ml-1 inline size-3 text-emerald-400" />}
                      </td>
                      {!o.available ? (
                        <td colSpan={4} className="p-2 text-right text-slate-500">{o.unavailableReason}</td>
                      ) : locked ? (
                        <td colSpan={4} className="p-2 text-right text-slate-500">
                          {twa ? <span className="inline-flex items-center gap-1"><Lock className="size-3" /> Locked</span> : <button onClick={onUpgrade} className="inline-flex items-center gap-1 hover:text-amber-300"><Lock className="size-3" /> Pro</button>}
                        </td>
                      ) : (
                        <>
                          <td className="tabular p-2 text-right text-rose-300">−{formatUsd(o.feeAmount)} <span className="text-slate-500">({(o.feePct * 100).toFixed(2)}%)</span></td>
                          <td className="tabular p-2 text-right text-rose-300">{o.flatDeductions ? `−${formatUsd(o.flatDeductions)}` : "—"}</td>
                          <td className="tabular p-2 text-right text-rose-300">{o.transferCost ? `−${formatUsd(o.transferCost)}` : "—"}</td>
                          <td className="tabular p-2 text-right font-semibold text-slate-100">{formatUsd(o.netAfterTransfer)}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {limits.exitOptimizer && v.exit.options.some((o) => o.available && o.transferNote) && (
            <ul className="mt-2 space-y-1 text-[11px] text-slate-500">
              {v.exit.options.filter((o) => o.available && o.transferNote).map((o) => (
                <li key={o.vaultCode}>Moving to {o.displayName}: {o.transferNote}</li>
              ))}
            </ul>
          )}
        </section>

        {/* Arbitrage on this spec */}
        {slab.arbitrage && (
          <section className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
            <p className="font-semibold text-emerald-300">Arbitrage on this card: +{formatUsd(slab.arbitrage.netSpread)} ({formatPct(slab.arbitrage.roiPct)})</p>
            <p className="mt-1 text-slate-300">
              Buy at {formatUsd(slab.arbitrage.buyAllIn)} all-in on eBay → exit via {QUOTE_SOURCE_LABELS[slab.arbitrage.bestExit.source]} for {formatUsd(slab.arbitrage.bestExit.netExit)} net.
            </p>
          </section>
        )}

        {/* Quote history */}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-100">Quote history</h3>
          {compSeries.length > 1 && (
            <div className="mb-2 h-28 rounded-lg border border-slate-800 bg-slate-950/40 p-2">
              <ResponsiveContainer width="99%" height="100%">
                <LineChart data={compSeries}>
                  <XAxis dataKey="date" hide />
                  <YAxis hide domain={["auto", "auto"]} />
                  <Tooltip contentStyle={{ background: "#020617", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} formatter={(x) => formatUsd(Number(x))} />
                  <Line type="monotone" dataKey="price" stroke="#10b981" dot={false} strokeWidth={2} name="Median comp" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-800">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-800">
                {quotes.slice(0, 40).map((q) => {
                  const listingHref = playSafeHref(q.listing_url, twa);
                  return (
                  <tr key={q.id}>
                    <td className="p-2 text-slate-400">{new Date(q.recorded_at).toLocaleDateString()}</td>
                    <td className="p-2 text-slate-300">{QUOTE_SOURCE_LABELS[q.source]}</td>
                    <td className="tabular p-2 text-right text-slate-100">
                      {formatUsd(q.price)}
                      {q.shipping_cost > 0 && <span className="text-slate-500"> +{formatUsd(q.shipping_cost)}</span>}
                    </td>
                    <td className="w-6 p-2">
                      {listingHref && (
                        <a href={listingHref} target="_blank" rel={twa ? "noopener noreferrer" : "noopener noreferrer sponsored"} className="text-sky-400"><ExternalLink className="size-3" /></a>
                      )}
                    </td>
                  </tr>
                  );
                })}
                {quotes.length === 0 && (
                  <tr><td className="p-4 text-center text-slate-500">No quotes yet — tap refresh.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Edit */}
        <section className="rounded-lg border border-slate-800 p-3">
          <h3 className="mb-2 text-sm font-semibold text-slate-100">Move or edit</h3>
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <LocationPicker id="drawer-vault" value={custody} onChange={setCustody} usedKeys={usedKeys} maxVaults={limits.maxVaults} />
            </div>
            <div>
              <Label htmlFor="drawer-cost">Cost basis ($)</Label>
              <Input id="drawer-cost" type="number" min="0" step="0.01" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
            </div>
            <div className="col-span-2">
              <Label htmlFor="drawer-myvalue">My value ($, optional)</Label>
              <Input id="drawer-myvalue" type="number" min="0" step="0.01" inputMode="decimal" placeholder="Used when there are no recent sales" value={myValue} onChange={(e) => setMyValue(e.target.value)} />
            </div>
          </div>
          {v.feesKnown === false || sellerPct !== "" ? (
            <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
              <p className="text-xs font-medium text-slate-300">{FEES_UNKNOWN_LABEL}</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <Label htmlFor="ov-seller">Seller fee (%)</Label>
                  <Input id="ov-seller" inputMode="decimal" value={sellerPct} onChange={(e) => setSellerPct(e.target.value)} placeholder="e.g. 6" />
                </div>
                <div>
                  <Label htmlFor="ov-flat">Flat fee ($)</Label>
                  <Input id="ov-flat" inputMode="decimal" value={flatFee} onChange={(e) => setFlatFee(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="ov-ship">Shipping ($)</Label>
                  <Input id="ov-ship" inputMode="decimal" value={shipFee} onChange={(e) => setShipFee(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="ov-wd">Withdrawal ($)</Label>
                  <Input id="ov-wd" inputMode="decimal" value={withdrawFee} onChange={(e) => setWithdrawFee(e.target.value)} />
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Enter a seller fee as a percent of sale price (6 means 6%). Saved on this location for you only.</p>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={!dirty || pending} onClick={() => run(() => updateSlab({
                slabId: slab.id,
                platform: custody.platform,
                customName: custody.customName ?? undefined,
                underlyingVaultCode: custody.underlyingVaultCode,
                costBasis: Number(cost),
                myValue: myValue === "" ? null : Number(myValue),
                feeOverride: (sellerPct !== "" || flatFee !== "" || shipFee !== "" || withdrawFee !== "")
                  ? {
                      sellerFeePct: sellerPct === "" ? null : (Number(sellerPct) > 1 ? Number(sellerPct) / 100 : Number(sellerPct)),
                      flatFee: flatFee === "" ? null : Number(flatFee),
                      shippingDeduction: shipFee === "" ? null : Number(shipFee),
                      withdrawalFee: withdrawFee === "" ? null : Number(withdrawFee),
                    }
                  : undefined,
              }), { success: "Slab updated" })}>
              <Save />Save
            </Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => refreshCardQuotes(slab.card_spec_id), { success: "Prices refreshed" })}>
              <RefreshCw className={pending ? "animate-spin" : ""} />Refresh prices
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() => {
                if (confirm(`Remove cert ${slab.cert_number}? This can't be undone.`)) run(() => deleteSlab(slab.id), { success: "Slab removed", onSuccess: onClose });
              }}
            >
              <Trash2 />Remove
            </Button>
          </div>
          {slab.notes && (
            <div className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/40 p-2.5">
              <p className="min-w-0 text-xs text-slate-400"><span className="font-medium text-slate-300">Notes: </span>{slab.notes}</p>
              <Button
                size="sm"
                variant="destructive"
                disabled={pending}
                aria-label="Delete note"
                onClick={() => {
                  if (confirm("Delete this note? The slab will stay in your collection. This can't be undone.")) {
                    run(() => deleteSlabNote(slab.id), { success: "Note deleted" });
                  }
                }}
              >
                <Trash2 />Delete note
              </Button>
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}
