"use client";
import { useMemo, useState } from "react";
import { ArrowRightLeft, ChevronRight, Lock, RefreshCw, Search, Trash2, Zap } from "lucide-react";
import { refreshCardQuotes, deleteSlab } from "@/app/actions/slabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { CategoryBadge, GradeBadge, PnlBadge, SlabThumb, VaultBadge } from "@/components/dashboard/shared";
import { useAction } from "@/components/dashboard/use-action";
import { QUOTE_SOURCE_LABELS, VAULT_LABELS } from "@/lib/constants";
import { FEES_UNKNOWN_LABEL } from "@/lib/custody";
import { buybackVaultsEnabled } from "@/lib/feature-flags";
import { useTwa } from "@/components/twa-provider";
import { hideLockedExitUi } from "@/lib/play-exit-ui";
import { formatUsd } from "@/lib/utils";
import { GRADERS, VAULT_CODES, type EnrichedSlab, type TierLimits } from "@/types/database";

type CatFilter = "all" | "sports" | "tcg";
type ArbFilter = "all" | "spread" | "move";
type SortKey = "value" | "pnl" | "net" | "recent";

function NetCell({ s }: { s: EnrichedSlab }) {
  const n = s.valuation.netInCurrentVault;
  const loc = s.displayLocationLabel ?? VAULT_LABELS[s.vault_location];
  if (s.valuation.feesKnown === false) {
    return (
      <Tooltip content={<p>{FEES_UNKNOWN_LABEL}</p>}>
        <span className="cursor-help border-b border-dotted border-slate-600 text-xs text-amber-300">{FEES_UNKNOWN_LABEL}</span>
      </Tooltip>
    );
  }
  return (
    <Tooltip
      content={
        <div className="space-y-1">
          <p className="font-semibold">Sell in {loc}</p>
          <p className="flex justify-between gap-6"><span>Gross</span><span className="tabular">{formatUsd(n.grossValue)}</span></p>
          <p className="flex justify-between gap-6"><span>Seller fee ({(n.feePct * 100).toFixed(2)}%)</span><span className="tabular text-rose-300">−{formatUsd(n.feeAmount)}</span></p>
          {n.flatDeductions > 0 && <p className="flex justify-between gap-6"><span>Shipping / flat</span><span className="tabular text-rose-300">−{formatUsd(n.flatDeductions)}</span></p>}
          <p className="flex justify-between gap-6 border-t border-slate-800 pt-1 font-semibold"><span>Net payout</span><span className="tabular text-emerald-300">{formatUsd(n.netPayout)}</span></p>
          <p className="text-[10px] text-slate-500">Take-home {n.effectiveTakeHomePct}% · value from {s.valuation.valueSource === "cost_basis" ? "cost basis (not enough sales yet)" : s.valuation.valueSource === "my_value" ? "your value" : s.valuation.valueSource === "sales" ? `${s.pricing?.n ?? 0} sale${s.pricing?.n === 1 ? "" : "s"} from ${s.pricing?.collectors ?? 0} collector${s.pricing?.collectors === 1 ? "" : "s"} (${s.pricing?.confidence ?? "low"} confidence)` : s.valuation.valueSource === "own_sales" ? "your sales only" : QUOTE_SOURCE_LABELS[s.valuation.valueSource]}</p>
        </div>
      }
    >
      <span className="tabular cursor-help border-b border-dotted border-slate-600">{formatUsd(n.netPayout)}</span>
    </Tooltip>
  );
}

function OptimizerCell({ s, enabled }: { s: EnrichedSlab; enabled: boolean }) {
  const twa = useTwa();
  const ex = s.valuation.exit;
  if (!enabled) {
    return (
      <Tooltip content={twa ? "The exit-vault optimizer isn't available on this account." : "Exit-vault optimizer is a Pro feature: compares net payout in every vault after fees and transfer costs."}>
        <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Lock className="size-3" /> {twa ? "Locked" : "Pro"}</span>
      </Tooltip>
    );
  }
  if (!ex.shouldMove) return <span className="text-xs text-slate-500">Hold / sell here</span>;
  return (
    <Tooltip
      side="left"
      content={
        <div className="space-y-1">
          <p className="font-semibold">Move to {ex.best.displayName}</p>
          <p className="flex justify-between gap-6"><span>Net here ({s.displayLocationLabel ?? VAULT_LABELS[ex.currentVault]})</span><span className="tabular">{formatUsd(ex.current.netAfterTransfer)}</span></p>
          <p className="flex justify-between gap-6"><span>Net in {ex.best.displayName}</span><span className="tabular">{formatUsd(ex.best.netPayout)}</span></p>
          <p className="flex justify-between gap-6"><span>Transfer cost</span><span className="tabular text-rose-300">−{formatUsd(ex.best.transferCost)}</span></p>
          {ex.best.transferNote && <p className="max-w-[260px] text-[11px] text-slate-400">{ex.best.transferNote}</p>}
          <p className="flex justify-between gap-6 border-t border-slate-800 pt-1 font-semibold"><span>Uplift</span><span className="tabular text-emerald-300">+{formatUsd(ex.upliftVsCurrent)}</span></p>
        </div>
      }
    >
      <span className="inline-flex cursor-help items-center gap-1 text-xs font-medium text-emerald-400">
        <ArrowRightLeft className="size-3" /> {ex.best.displayName} +{formatUsd(ex.upliftVsCurrent, { whole: true })}
      </span>
    </Tooltip>
  );
}

export function SlabInventoryTable({ slabs, limits, onSelect }: { slabs: EnrichedSlab[]; limits: TierLimits; onSelect: (id: string) => void }) {
  const twa = useTwa();
  const hideLocked = hideLockedExitUi(twa, limits.exitOptimizer);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<CatFilter>("all");
  const [vault, setVault] = useState<string>("all");
  const [grader, setGrader] = useState<string>("all");
  const [arb, setArb] = useState<ArbFilter>("all");
  const [sort, setSort] = useState<SortKey>("value");
  const { pending, run } = useAction();
  const [busyId, setBusyId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = slabs.filter((s) => {
      if (cat !== "all" && s.spec.category !== cat) return false;
      if (vault !== "all" && (s.displayLocationKey ?? s.vault_location) !== vault) return false;
      if (grader !== "all" && s.grader !== grader) return false;
      if (arb === "spread" && !s.arbitrage) return false;
      if (arb === "move" && !s.valuation.exit.shouldMove) return false;
      if (needle && !`${s.title} ${s.cert_number} ${s.spec.sport_or_game}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    const by: Record<SortKey, (a: EnrichedSlab, b: EnrichedSlab) => number> = {
      value: (a, b) => b.valuation.grossValue - a.valuation.grossValue,
      net: (a, b) => b.valuation.netInCurrentVault.netPayout - a.valuation.netInCurrentVault.netPayout,
      pnl: (a, b) => b.valuation.unrealizedPnl - a.valuation.unrealizedPnl,
      recent: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    };
    return filtered.sort(by[sort]);
  }, [slabs, q, cat, vault, grader, arb, sort]);

  const refresh = (s: EnrichedSlab) => {
    setBusyId(s.id);
    run(() => refreshCardQuotes(s.card_spec_id), {
      success: (d) => (d.lowestAsk ? `Prices refreshed · lowest ask ${formatUsd(d.lowestAsk)}` : "Prices refreshed"),
      onSuccess: () => setBusyId(null),
      onError: () => setBusyId(null),
    });
  };
  const remove = (s: EnrichedSlab) => {
    if (!confirm(`Remove ${s.title} (cert ${s.cert_number}) from your portfolio? This can't be undone.`)) return;
    setBusyId(s.id);
    run(() => deleteSlab(s.id), { success: "Slab removed", onSuccess: () => setBusyId(null), onError: () => setBusyId(null) });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <Tabs<CatFilter>
          value={cat}
          onChange={setCat}
          items={[
            { value: "all", label: `All (${slabs.length})` },
            { value: "sports", label: "Sports" },
            { value: "tcg", label: "TCG" },
          ]}
        />
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <div className="relative col-span-2 sm:w-56">
            <Search className="absolute left-2.5 top-2.5 size-4 text-slate-500" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player, set, cert…" className="pl-8" />
          </div>
          <Select value={vault} onChange={(e) => setVault(e.target.value)} className="sm:w-40" aria-label="Vault filter">
            <option value="all">All vaults</option>
            {buybackVaultsEnabled()
              ? [...new Set(slabs.map((s) => s.displayLocationKey ?? s.vault_location))].sort().map((v) => (
                  <option key={v} value={v}>{slabs.find((s) => (s.displayLocationKey ?? s.vault_location) === v)?.displayLocationLabel ?? VAULT_LABELS[v as keyof typeof VAULT_LABELS] ?? v}</option>
                ))
              : VAULT_CODES.map((v) => <option key={v} value={v}>{VAULT_LABELS[v]}</option>)}
          </Select>
          <Select value={grader} onChange={(e) => setGrader(e.target.value)} className="sm:w-32" aria-label="Grader filter">
            <option value="all">All graders</option>
            {GRADERS.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
          <Select value={arb} onChange={(e) => setArb(e.target.value as ArbFilter)} className="sm:w-40" aria-label="Arbitrage filter">
            <option value="all">Any status</option>
            <option value="spread">Has arb spread</option>
            {!hideLocked && <option value="move">Move recommended</option>}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="sm:w-36" aria-label="Sort">
            <option value="value">Sort: Value</option>
            <option value="net">Sort: Net payout</option>
            <option value="pnl">Sort: P&amp;L</option>
            <option value="recent">Sort: Recent</option>
          </Select>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-500">No slabs match these filters.</p>
      ) : (
        <>
          {/* Desktop / tablet table */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60 md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="p-3">Slab</th>
                  <th className="p-3">Vault</th>
                  <th className="p-3 text-right">Cost</th>
                  <th className="p-3 text-right">Market</th>
                  <th className="p-3 text-right">Net payout</th>
                  <th className="p-3 text-right">P&amp;L</th>
                  {!hideLocked && <th className="p-3">Move / Sell</th>}
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {rows.map((s) => (
                  <tr key={s.id} className="cursor-pointer transition-colors hover:bg-slate-800/40" onClick={() => onSelect(s.id)}>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <SlabThumb src={s.front_image_url} alt={s.title} />
                        <div className="min-w-0">
                          <p className="max-w-xs truncate font-medium text-slate-100">{s.spec.year} {s.spec.subject_name}</p>
                          <p className="max-w-xs truncate text-xs text-slate-400">{s.spec.brand_set} #{s.spec.card_number}{s.spec.variant !== "Base" ? ` · ${s.spec.variant}` : ""}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <GradeBadge spec={s.spec} />
                            <CategoryBadge spec={s.spec} />
                            {s.arbitrage?.qualifies && <Badge variant="gain"><Zap className="size-3" />Arb</Badge>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3"><VaultBadge vault={s.vault_location} label={s.displayLocationLabel} /></td>
                    <td className="tabular p-3 text-right text-slate-300">{formatUsd(s.cost_basis)}</td>
                    <td className="tabular p-3 text-right text-slate-100">{formatUsd(s.valuation.grossValue)}</td>
                    <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}><NetCell s={s} /></td>
                    <td className="p-3 text-right"><PnlBadge value={s.valuation.unrealizedPnl} pct={s.valuation.unrealizedPnlPct} /></td>
                    {!hideLocked && <td className="p-3" onClick={(e) => e.stopPropagation()}><OptimizerCell s={s} enabled={limits.exitOptimizer} /></td>}
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" title="Refresh prices" disabled={pending && busyId === s.id} onClick={() => refresh(s)}>
                          <RefreshCw className={pending && busyId === s.id ? "animate-spin" : ""} />
                        </Button>
                        <Button variant="ghost" size="icon" title="Remove" disabled={pending && busyId === s.id} onClick={() => remove(s)}>
                          <Trash2 />
                        </Button>
                        <Button variant="ghost" size="icon" title="Details" onClick={() => onSelect(s.id)}>
                          <ChevronRight />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-2 md:hidden">
            {rows.map((s) => (
              <li key={s.id}>
                <button onClick={() => onSelect(s.id)} className="flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left active:bg-slate-800/60">
                  <SlabThumb src={s.front_image_url} alt={s.title} className="h-16 w-11" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-100">{s.spec.year} {s.spec.subject_name}</p>
                    <p className="truncate text-xs text-slate-400">{s.spec.brand_set}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <GradeBadge spec={s.spec} />
                      <VaultBadge vault={s.vault_location} label={s.displayLocationLabel} />
                      {s.arbitrage?.qualifies && <Badge variant="gain"><Zap className="size-3" />Arb</Badge>}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="tabular text-sm font-semibold text-slate-100">{formatUsd(s.valuation.grossValue, { whole: true })}</p>
                    <p className="tabular text-[11px] text-amber-300">net {formatUsd(s.valuation.netInCurrentVault.netPayout, { whole: true })}</p>
                    <div className="mt-1"><PnlBadge value={s.valuation.unrealizedPnl} /></div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
