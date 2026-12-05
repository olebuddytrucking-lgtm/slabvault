"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, Info } from "lucide-react";
import { findOptimalExitForCustody } from "@/lib/services/custody-exit";
import { FANATICS_BEST_LABEL, MOVE_IN_ESTIMATE_LABEL, NOT_ACCEPTING_LABEL, PLATFORM_FEES, moveInCostFor } from "@/config/fees";
import { CUSTODY_LABELS, custodyPickerOrder, FEES_UNKNOWN_LABEL, feesAreKnown, isSellThroughDestination, publishedFeeVault, type CustodyInput, type CustodyPlatformCode } from "@/lib/custody";
import { cn, formatPct, formatUsd, round2 } from "@/lib/utils";
import { VAULT_CODES, type VaultCode, type VaultFeeRule } from "@/types/database";

const EXIT_LABELS: Record<string, string> = {
  ...Object.fromEntries(VAULT_CODES.map((c) => [c, PLATFORM_FEES[c].exitLabel])),
};
const startLabel = (from: CustodyPlatformCode) => CUSTODY_LABELS[from];
const rowLabel = (vaultCode: string, displayName: string, isCurrent: boolean, from: CustodyPlatformCode) =>
  isCurrent && !isSellThroughDestination(from) ? CUSTODY_LABELS[from] : (EXIT_LABELS[vaultCode] ?? displayName);
const PRESETS = [100, 500, 1000, 2500, 10000];

type Category = "sports" | "tcg";

export function PublicFeeCalculator({ feeRules, hideCta = false }: { feeRules: VaultFeeRule[]; hideCta?: boolean }) {
  const [price, setPrice] = useState("1000");
  const [category, setCategory] = useState<Category>("sports");
  const [from, setFrom] = useState<CustodyPlatformCode>("physical");
  const [underlying, setUnderlying] = useState<VaultCode | "">("");
  const [sellerPct, setSellerPct] = useState("");
  const [withdrawFee, setWithdrawFee] = useState("");
  const [cost, setCost] = useState("");

  // Shareable URLs: /calculator?price=1450&from=psa_vault&cost=900&cat=tcg
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p = q.get("price");
    if (p && Number(p) > 0) setPrice(p);
    const f = q.get("from") as CustodyPlatformCode | null;
    if (f && custodyPickerOrder().includes(f)) setFrom(f);
    const u = q.get("held");
    if (u === "psa_vault" || u === "fanatics") setUnderlying(u);
    const c = q.get("cost");
    if (c && Number(c) >= 0) setCost(c);
    if (q.get("cat") === "tcg") setCategory("tcg");
  }, []);
  useEffect(() => {
    const q = new URLSearchParams({ price, from, cat: category, ...(cost ? { cost } : {}), ...(underlying ? { held: underlying } : {}) });
    window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
  }, [price, from, cost, category, underlying]);

  /** Splits a move cost into PSA's published withdrawal shipping and our move-in estimate, each labeled. */
  const moveParts = (o: { vaultCode: VaultCode; transferCost: number }): string[] => {
    if (o.transferCost <= 0) return [];
    const inbound = o.vaultCode === "physical" || o.vaultCode === from ? 0 : Math.min(o.transferCost, moveInCostFor(o.vaultCode));
    const withdrawal = round2(o.transferCost - inbound);
    const parts: string[] = [];
    if (withdrawal > 0) parts.push(PLATFORM_FEES[from as VaultCode]?.withdrawalSchedule ? `withdrawal ${formatUsd(withdrawal)} (shipping published by ${PLATFORM_FEES[from as VaultCode].label.replace(/ Vault$/, "")})` : `withdrawal ${formatUsd(withdrawal)}`);
    if (inbound > 0) parts.push(`move-in ${formatUsd(inbound)} ${PLATFORM_FEES[o.vaultCode].moveInEstimated ? "(estimate)" : ""}`.trim());
    return parts;
  };
  const gross = Math.max(0, Number(price) || 0);
  const basis = cost === "" ? null : Math.max(0, Number(cost) || 0);
  const start: CustodyInput = {
    platform: from,
    underlyingVaultCode: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && (from === "the_collectibles" || from === "trove") ? (underlying || null) : null,
  };
  const override = process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && sellerPct !== ""
    ? { seller_fee_pct: Number(sellerPct) > 1 ? Number(sellerPct) / 100 : Number(sellerPct), withdrawal_fee: withdrawFee === "" ? 0 : Number(withdrawFee) }
    : null;
  const rec = useMemo(() => findOptimalExitForCustody(gross, start, feeRules, override), [gross, from, underlying, sellerPct, withdrawFee, feeRules]);
  const known = process.env.NEXT_PUBLIC_FEATURE_BUYBACK !== "true" || rec.feesKnown;
  const rankedOptions = rec.options.filter((o) => o.available && isSellThroughDestination(o.vaultCode));
  const worst = rankedOptions[rankedOptions.length - 1];
  const spreadBestWorst = worst ? round2(rec.best.netAfterTransfer - worst.netAfterTransfer) : 0;

  return (
    <div className="space-y-5">
      {/* Inputs */}
      <div className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
        <div>
          <label htmlFor="calc-price" className="mb-1 block text-xs font-medium text-slate-400">Estimated sale price ($)</label>
          <input
            id="calc-price"
            type="number"
            min="0"
            step="1"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-lg font-semibold text-slate-50 focus:border-emerald-500/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />
          <div className="mt-2 flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p} onClick={() => setPrice(String(p))} className={cn("rounded-md border px-2 py-0.5 text-[11px]", Number(price) === p ? "border-emerald-500/50 text-emerald-300" : "border-slate-700 text-slate-400 hover:text-slate-200")}>
                {formatUsd(p, { whole: true })}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-400">Card category</span>
          <div className="grid h-11 grid-cols-2 gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1" role="radiogroup">
            {(["sports", "tcg"] as const).map((c) => (
              <button key={c} role="radio" aria-checked={category === c} onClick={() => setCategory(c)} className={cn("rounded-md text-sm font-medium", category === c ? "bg-slate-800 text-slate-50" : "text-slate-400")}>
                {c === "sports" ? "Sports Card" : "Pokémon / TCG"}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">These fee schedules are the same for sports cards and TCG.</p>
        </div>
        <div>
          <label htmlFor="calc-from" className="mb-1 block text-xs font-medium text-slate-400">Where the slab is now</label>
          <select id="calc-from" value={from} onChange={(e) => { setFrom(e.target.value as CustodyPlatformCode); setUnderlying(""); }} className="h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 focus:border-emerald-500/60 focus:outline-none">
            {custodyPickerOrder().map((v) => <option key={v} value={v}>{CUSTODY_LABELS[v]}</option>)}
          </select>
          {process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && (from === "the_collectibles" || from === "trove") && (
            <select aria-label="Underlying vault" value={underlying} onChange={(e) => setUnderlying((e.target.value || "") as VaultCode | "")} className="mt-2 h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-slate-100">
              <option value="">Underlying vault: I don't know</option>
              <option value="psa_vault">Held at PSA Vault</option>
              {from === "the_collectibles" && <option value="fanatics">Held at Fanatics Vault</option>}
            </select>
          )}
          {process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && !known && (
            <div className="mt-2 space-y-1">
              <p className="text-[11px] text-slate-400">{FEES_UNKNOWN_LABEL}</p>
              <div className="flex gap-2">
                <input aria-label="Your seller fee percent" placeholder="Seller % " value={sellerPct} onChange={(e) => setSellerPct(e.target.value)} className="h-8 w-1/2 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100" />
                <input aria-label="Your withdrawal fee" placeholder="Withdrawal $" value={withdrawFee} onChange={(e) => setWithdrawFee(e.target.value)} className="h-8 w-1/2 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100" />
              </div>
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-400">Moving it costs any withdrawal fee plus move-in shipping. {MOVE_IN_ESTIMATE_LABEL}.</p>
        </div>
        <div>
          <label htmlFor="calc-cost" className="mb-1 block text-xs font-medium text-slate-400">Cost basis ($, optional)</label>
          <input id="calc-cost" type="number" min="0" step="0.01" inputMode="decimal" placeholder="What you paid" value={cost} onChange={(e) => setCost(e.target.value)} className="h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 focus:border-emerald-500/60 focus:outline-none" />
          <p className="mt-2 text-[11px] text-slate-500">Adds net profit and ROI to every row.</p>
        </div>
      </div>

      {/* Best exit headline */}
      {gross > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 via-emerald-500/5 to-transparent p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Award className="mt-0.5 size-6 shrink-0 text-emerald-400" />
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <span>Best exit platform</span>{" "}
                {PLATFORM_FEES[rec.best.vaultCode]?.assumption && <span className="rounded-md border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-emerald-200" data-best-badge>{FANATICS_BEST_LABEL}</span>}
              </p>
              <p className="text-lg font-semibold text-slate-50">
                {!known
                  ? FEES_UNKNOWN_LABEL
                  : <>{rowLabel(rec.best.vaultCode, rec.best.displayName, rec.best.isCurrent, from)}: <span className="tabular text-emerald-300">{formatUsd(rec.best.netAfterTransfer)}</span> take-home</>}
              </p>
              <p className="text-sm text-slate-300">
                {!known
                  ? "Sell-through numbers below do not include getting the slab out of this location until you enter fees."
                  : rec.best.isCurrent
                  ? `Selling where it sits (${startLabel(from)}) is already your best net.`
                  : `That's ${formatUsd(rec.upliftVsCurrent)} more than selling from ${startLabel(from)}${rec.best.transferCost ? `, even after ${formatUsd(rec.best.transferCost)} to move it` : ""}.`}{" "}
                {known ? <>Best vs. worst ranked platform: {formatUsd(spreadBestWorst)}.</> : null}
              </p>
              {PLATFORM_FEES[rec.best.vaultCode]?.assumption && (
                <p className="mt-1 text-xs text-slate-300">{EXIT_LABELS[rec.best.vaultCode]} {PLATFORM_FEES[rec.best.vaultCode]?.assumption}.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Comparison: stacked cards on a phone, table from md up so nothing clips. */}
      <ul className="space-y-2 md:hidden">
        {rec.options.map((o) => {
          const isBest = known && o.available && o.vaultCode === rec.best.vaultCode && o.isCurrent === rec.best.isCurrent;
          const deductions = round2(o.flatDeductions + o.transferCost);
          if (!o.available || (o.isCurrent && !known)) {
            return (
              <li key={`${o.vaultCode}-${o.isCurrent ? "current" : "exit"}`} className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-slate-400">{rowLabel(o.vaultCode, o.displayName, o.isCurrent, from)}</p>{" "}
                  <p className="text-right text-xs text-slate-400">{o.unavailableReason ?? NOT_ACCEPTING_LABEL}</p>
                </div>
              </li>
            );
          }
          return (
            <li key={`${o.vaultCode}-${o.isCurrent ? "current" : "exit"}`} className={cn("rounded-xl border p-3", isBest ? "border-emerald-500/40 bg-emerald-500/[0.07]" : "border-slate-800 bg-slate-900/70")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-100">{rowLabel(o.vaultCode, o.displayName, o.isCurrent, from)}</p>
                  {isSellThroughDestination(o.vaultCode) && PLATFORM_FEES[o.vaultCode].estimateLabel && <p className="text-[10px] text-slate-400">{PLATFORM_FEES[o.vaultCode].estimateLabel}</p>}
                  {!isBest && PLATFORM_FEES[o.vaultCode]?.assumption && <p className="text-[10px] text-slate-400">{EXIT_LABELS[o.vaultCode]} {PLATFORM_FEES[o.vaultCode].assumption}</p>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {isBest && <span className="rounded-md border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300" data-best-badge>Best exit{PLATFORM_FEES[o.vaultCode]?.assumption && <span className="font-medium normal-case"> {FANATICS_BEST_LABEL}</span>}</span>}
                    {o.isCurrent && <span className="rounded-md border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">Current</span>}
                  </div>
                </div>
                <p className={cn("shrink-0 tabular text-base font-semibold", isBest ? "text-emerald-300" : "text-slate-50")}>{formatUsd(o.netAfterTransfer)}</p>
              </div>
              <p className="mt-2 text-[11px] leading-snug text-slate-400">
                Fee −{formatUsd(o.feeAmount)}
                {deductions ? ` · ship/move −${formatUsd(deductions)}` : ""}
                {moveParts(o).length > 0 && <span className="block text-[10px] text-slate-500">{moveParts(o).join(" · ")}</span>}
              </p>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/70 md:block">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="sr-only">Net payout by platform for a {formatUsd(gross)} {category === "tcg" ? "Pokémon / TCG" : "sports card"} slab currently in {startLabel(from)}</caption>
          <thead className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="p-3">Sell through</th>
              <th className="p-3 text-right">Gross sale</th>
              <th className="p-3 text-right">Seller fee</th>
              <th className="p-3 text-right">Withdrawal / shipping</th>
              <th className="p-3 text-right">Net take-home</th>
              {basis != null && <th className="p-3 text-right">Net profit (ROI)</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {rec.options.map((o) => {
              const isBest = known && o.available && o.vaultCode === rec.best.vaultCode && o.isCurrent === rec.best.isCurrent;
              const deductions = round2(o.flatDeductions + o.transferCost);
              const profit = basis != null ? round2(o.netAfterTransfer - basis) : null;
              if (!o.available || (o.isCurrent && !known)) {
                return (
                  <tr key={`${o.vaultCode}-${o.isCurrent ? "current" : "exit"}`}>
                    <td className="p-3"><span className="font-medium text-slate-400">{rowLabel(o.vaultCode, o.displayName, o.isCurrent, from)}</span></td>
                    <td className="p-3 text-right text-slate-400" colSpan={basis != null ? 5 : 4}>{" "}{o.unavailableReason ?? NOT_ACCEPTING_LABEL}</td>
                  </tr>
                );
              }
              return (
                <tr key={`${o.vaultCode}-${o.isCurrent ? "current" : "exit"}`} className={cn(isBest && "bg-emerald-500/[0.07]")}>
                  <td className="p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-100">{rowLabel(o.vaultCode, o.displayName, o.isCurrent, from)}</span>
                      {isSellThroughDestination(o.vaultCode) && PLATFORM_FEES[o.vaultCode].estimateLabel && <span className="text-[10px] text-slate-400">{PLATFORM_FEES[o.vaultCode].estimateLabel}</span>}
                      {!isBest && PLATFORM_FEES[o.vaultCode]?.assumption && <>{" "}<span className="basis-full text-[10px] text-slate-400">{EXIT_LABELS[o.vaultCode]} {PLATFORM_FEES[o.vaultCode].assumption}</span></>}
                      {isBest && <>{" "}<span className="rounded-md border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300" data-best-badge>Best exit{PLATFORM_FEES[o.vaultCode]?.assumption && <span className="font-medium normal-case"> {FANATICS_BEST_LABEL}</span>}</span></>}
                      {o.isCurrent && <span className="rounded-md border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">Current</span>}
                    </div>
                  </td>
                  <td className="tabular p-3 text-right text-slate-300">{formatUsd(o.grossValue)}</td>
                  <td className="tabular p-3 text-right text-rose-300">
                    −{formatUsd(o.feeAmount)} <span className="text-slate-500">({(o.feePct * 100).toFixed(2)}%)</span>
                  </td>
                  <td className="tabular p-3 text-right text-rose-300">
                    {deductions ? `−${formatUsd(deductions)}` : <span className="text-slate-500">$0.00</span>}
                    {(o.flatDeductions > 0 || o.transferCost > 0) && (
                      <span className="block text-[10px] text-slate-500">
                        {[o.flatDeductions > 0 && `ship/flat ${formatUsd(o.flatDeductions)}${o.vaultCode === "physical" ? " (estimate)" : ""}`, ...moveParts(o)].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </td>
                  <td className={cn("tabular p-3 text-right text-base font-semibold", isBest ? "text-emerald-300" : "text-slate-50")}>{formatUsd(o.netAfterTransfer)}</td>
                  {basis != null && profit != null && (
                    <td className={cn("tabular p-3 text-right font-medium", profit >= 0 ? "text-emerald-400" : "text-rose-400")}>
                      {profit >= 0 ? "+" : "−"}{formatUsd(Math.abs(profit))}
                      <span className="block text-[11px] opacity-80">{basis > 0 ? formatPct((profit / basis) * 100) : "—"}</span>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rec.options.some((o) => o.available && o.transferNote) && (
        <ul className="space-y-1 text-xs text-slate-400" aria-label="What is in the move cost">
          {rec.options.filter((o) => o.available && o.transferNote && !o.isCurrent).map((o) => (
            <li key={`${o.vaultCode}-${o.isCurrent ? "current" : "exit"}`}>
              <span className="font-medium text-slate-300">Moving to {EXIT_LABELS[o.vaultCode] ?? o.displayName}:</span> {o.transferNote}
            </li>
          ))}
        </ul>
      )}

      <p className="flex items-start gap-1.5 text-xs text-slate-500">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        Fees use SlabVault&apos;s current schedule (tiered seller fees, flat fees, shipping and withdrawal costs). Platforms change their terms, so confirm with each one before you sell. Not financial advice.
      </p>

      {/* Sticky CTA */}
      {!hideCta && <div className="sticky bottom-3 z-20">
        <Link
          href={`/?ref=calculator&cat=${category}`}
          className="group flex flex-col items-start gap-3 rounded-2xl border border-emerald-500/50 bg-slate-950/95 p-4 shadow-2xl shadow-emerald-950/50 backdrop-blur transition-colors hover:border-emerald-400 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-slate-200">
            Track every slab across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your safe in one portfolio, with net payout after fees for each.
          </p>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 group-hover:bg-emerald-400">
            Track your first 25 slabs free <ArrowRight className="size-4" />
          </span>
        </Link>
      </div>}
    </div>
  );
}
