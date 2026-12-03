"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BellRing, BookHeart, Boxes, Calculator, Database, Download, Heart, Info, Loader2, LogOut, Plus, Puzzle, Settings, Sparkles, Zap } from "lucide-react";
import { VaultDial } from "@/components/home/Logo";
import Link from "next/link";
import { exportPortfolioCsv, loadDemoPortfolio } from "@/app/actions/slabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { AddSlabModal } from "@/components/dashboard/AddSlabModal";
import { ArbitrageFeed } from "@/components/dashboard/ArbitrageFeed";
import { PortfolioOverview } from "@/components/dashboard/PortfolioOverview";
import { PortfolioValuePanel } from "@/components/dashboard/PortfolioValuePanel";
import { InsuranceReportButton } from "@/components/dashboard/InsuranceReportButton";
import { SlabDetailDrawer } from "@/components/dashboard/SlabDetailDrawer";
import { SlabInventoryTable } from "@/components/dashboard/SlabInventoryTable";
import { UpgradeModal } from "@/components/dashboard/UpgradeModal";
import { ExtensionTokenModal } from "@/components/dashboard/ExtensionTokenModal";
import { WatchlistPanel } from "@/components/dashboard/WatchlistPanel";
import { WantListPanel } from "@/components/pricing/WantListPanel";
import { useAction } from "@/components/dashboard/use-action";
import { SUPPORT_EMAIL, TIER_PRICING } from "@/lib/constants";
import { overLimitMessage } from "@/lib/tiers";
import { useTwa } from "@/components/twa-provider";
import type { DashboardData, VaultCode } from "@/types/database";

type Tab = "inventory" | "arbitrage" | "watchlist" | "want" | "legacy";

function IntegrationChip({ label, live }: { label: string; live: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${live ? "border-emerald-500/30 text-emerald-300" : "border-slate-700 text-slate-400"}`}>
      <span className={`size-1.5 rounded-full ${live ? "bg-emerald-400" : "bg-slate-500"}`} />
      {label} {live ? "live" : "coming soon"}
    </span>
  );
}

export function DashboardShell({ data, twa = false, legacyEnabled = false }: { data: DashboardData; twa?: boolean; legacyEnabled?: boolean }) {
  const twaSession = useTwa() || twa;
  const [tab, setTab] = useState<Tab>("inventory");
  const [addOpen, setAddOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [extOpen, setExtOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [emptyWantOpen, setEmptyWantOpen] = useState(false);
  const demo = useAction();
  const exporter = useAction();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const c = params.get("checkout");
    if (c === "success") toast("success", "Subscription active — welcome aboard!");
    if (c === "cancelled") toast("info", "Checkout cancelled.");
    const ce = params.get("checkout_error");
    if (ce) toast("error", ce);
    if (c || ce) router.replace("/");
    // "See plans" from the Legacy pages (website only).
    if (params.get("plans") === "1") {
      if (!twaSession) setUpgradeOpen(true);
      router.replace("/");
    }
  }, [params, router, toast, twaSession]);

  const selected = useMemo(() => data.slabs.find((s) => s.id === selectedId) ?? null, [data.slabs, selectedId]);
  const usedVaults = useMemo(() => [...new Set(data.slabs.map((s) => s.vault_location))] as VaultCode[], [data.slabs]);
  const triggered = data.watchlist.filter((w) => w.isTriggered).length;
  const overLimit = data.slabs.length > data.limits.maxSlabs || usedVaults.length > data.limits.maxVaults;

  const loadDemo = () =>
    demo.run(() => loadDemoPortfolio(), {
      success: (d) => `Loaded ${d.slabs} demo slabs across 5 vaults`,
    });

  const requestUpgrade = () => {
    if (twaSession) {
      toast("info", "This feature isn't on your current plan.");
      return;
    }
    setUpgradeOpen(true);
  };

  const doExport = () => {
    if (!data.limits.csvExport) {
      requestUpgrade();
      return;
    }
    exporter.run(() => exportPortfolioCsv(), {
      refresh: false,
      success: "CSV exported",
      onSuccess: ({ filename, csv }) => {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      },
    });
  };

  const signOut = async () => {
    const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
    await createSupabaseBrowserClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-7xl px-3 pb-16 sm:px-6">
      {/* Header */}
      <header className="sticky top-0 z-30 -mx-3 mb-4 border-b border-slate-800/80 bg-slate-950/85 px-3 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <VaultDial className="size-9" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-slate-50">SlabVault</h1>
                <span className="text-xs text-slate-500">VaultPulse</span>
                {!twaSession && (
                <button onClick={requestUpgrade}>
                  <Badge variant={data.profile.tier === "free" ? "muted" : "vault"}>{TIER_PRICING[data.profile.tier].short}</Badge>
                </button>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {data.mode === "memory" && <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"><Database className="size-2.5" />Demo store</span>}
                <IntegrationChip label="PSA" live={data.integrations.psa} />
                <IntegrationChip label="eBay" live={data.integrations.ebay} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.mode === "memory" && (
              <Button variant="outline" size="sm" onClick={loadDemo} disabled={demo.pending}>
                {demo.pending ? <Loader2 className="animate-spin" /> : <Sparkles />}
                <span className="hidden sm:inline">Load Demo Portfolio (12 Sports &amp; Pokémon Slabs)</span>
                <span className="sm:hidden">Load demo</span>
              </Button>
            )}
            <Link href="/calculator" className="hidden lg:block">
              <Button variant="ghost" size="sm" title="Public fee calculator"><Calculator />Calculator</Button>
            </Link>
            <Button variant="secondary" size="sm" onClick={() => setExtOpen(true)} title="Chrome extension">
              <Puzzle /><span className="hidden md:inline">Extension</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={doExport} disabled={exporter.pending} title={twaSession ? "CSV tax / cost-basis export: one row per slab with cert, grade, vault, acquired date, holding days and short/long-term, cost basis, value and its source, fees, net payout and unrealized P&L" : "CSV tax / cost-basis export: one row per slab with cert, grade, vault, acquired date, holding days and short/long-term, cost basis, value and its source, fees, net payout, unrealized P&L and best place to sell"}>
              {exporter.pending ? <Loader2 className="animate-spin" /> : <Download />}
              <span className="hidden md:inline">CSV</span>
            </Button>
            {data.slabs.length > 0 && (
              <InsuranceReportButton allowed={data.limits.insuranceReport} email={data.profile.email} onUpgrade={requestUpgrade} />
            )}
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus />Add slab
            </Button>
            {data.profile.tier !== "flipper" && !twaSession && (
              <Button size="sm" variant="amber" onClick={requestUpgrade}>Upgrade</Button>
            )}
            <Link href="/settings" aria-label="Settings">
              <Button size="icon" variant="ghost" title="Settings"><Settings /></Button>
            </Link>
            {data.mode === "supabase" && (
              <Button size="icon" variant="ghost" onClick={signOut} title="Sign out"><LogOut /></Button>
            )}
          </div>
        </div>
      </header>

      {overLimit && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
          <span>{overLimitMessage(data.limits.maxSlabs, data.limits.maxVaults, TIER_PRICING[data.profile.tier].label, twaSession ? "play" : "web")}</span>
          {!twaSession && <Button size="sm" variant="amber" onClick={requestUpgrade}>See plans</Button>}
        </div>
      )}

      {data.slabs.length === 0 ? (
        <section className="mt-10 flex flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-10 text-center">
          <Boxes className="size-10 text-emerald-400" />
          <div>
            <h2 className="text-lg font-semibold text-slate-50">Your cross-vault portfolio starts here</h2>
            <p className="mx-auto mt-1 max-w-lg text-sm text-slate-400">
              Add a slab by hand or upload a spreadsheet to see your portfolio value, P&amp;L and what you&apos;d take home after every vault&apos;s fees. Values are the ones you enter (or what you paid) until live eBay comps arrive
              {data.mode === "memory" ? " — or load the demo portfolio to explore every feature in one click." : "."}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {data.mode === "memory" && (
              <Button onClick={loadDemo} disabled={demo.pending}>{demo.pending ? <Loader2 className="animate-spin" /> : <Sparkles />}Load Demo Portfolio</Button>
            )}
            <Button variant="secondary" onClick={() => setAddOpen(true)}><Plus />Add your first slab</Button>
            <Button variant="ghost" onClick={() => setEmptyWantOpen((o) => !o)}><Heart />Want list</Button>
          </div>
        </section>
      ) : null}
      {data.slabs.length === 0 && emptyWantOpen && (
        <section className="mt-5"><WantListPanel onUpgrade={requestUpgrade} /></section>
      )}
      {data.slabs.length === 0 ? null : (
        <div className="space-y-5">
          <p className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-3 py-2 text-xs leading-5 text-sky-100">
            <Info className="mt-0.5 size-3.5 shrink-0 text-sky-300" />
            <span>{data.pricingAvailable ? <>Each value comes only from recent sales of the same card, grade and grader, with a confidence label. With no sales yet, it&apos;s your value (or what you paid). Tap any slab to see the sales or add one you&apos;ve seen.</> : <>Values here are the ones you enter for each slab (or what you paid, if you haven&apos;t set one) until live eBay comps arrive. Tap any slab and set &ldquo;My value&rdquo; to update it.</>}</span>
          </p>
          <PortfolioOverview kpis={data.kpis} history={data.history} byVault={data.byVault} byCategory={data.byCategory} exitOptimizer={data.limits.exitOptimizer} />
          <PortfolioValuePanel grossGain={data.grossGain} locations={data.locations} snapshots={data.snapshots} />

          <section className="space-y-3">
            <Tabs<Tab>
              value={tab}
              onChange={(t) => (t === "legacy" ? router.push("/legacy") : setTab(t))}
              items={[
                { value: "inventory", label: <><Boxes className="size-4" />Inventory</> },
                { value: "arbitrage", label: <><Zap className="size-4" />Arbitrage{data.kpis.activeArbitrageSpreads > 0 && <Badge variant="gain">{data.kpis.activeArbitrageSpreads}</Badge>}</> },
                { value: "watchlist", label: <><BellRing className="size-4" />Watchlist{triggered > 0 && <Badge variant="vault">{triggered}</Badge>}</> },
                { value: "want", label: <><Heart className="size-4" />Want list</> },
                // Legacy Mode: website only, never in the Play app.
                ...(legacyEnabled && !twaSession ? [{ value: "legacy" as Tab, label: <><BookHeart className="size-4" />Legacy</> }] : []),
              ]}
            />
            {tab === "inventory" && <SlabInventoryTable slabs={data.slabs} limits={data.limits} onSelect={setSelectedId} />}
            {tab === "arbitrage" && <ArbitrageFeed opportunities={data.arbitrage} limits={data.limits} onUpgrade={requestUpgrade} />}
            {tab === "watchlist" && <WatchlistPanel items={data.watchlist} specs={data.specsForWatch} limits={data.limits} />}
            {tab === "want" && <WantListPanel onUpgrade={requestUpgrade} />}
          </section>
        </div>
      )}

      <footer className="mt-12 text-center text-[11px] text-slate-600">
        <p>SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company. Market data is informational, not financial advice. Prices in demo mode are illustrative.</p>
        <nav className="mt-2 flex justify-center gap-4 text-slate-500" aria-label="Legal">
          <a href="/privacy" className="hover:text-slate-300">Privacy</a>
          <a href="/delete-account" className="hover:text-slate-300">Delete account</a>
          <a href="/terms" className="hover:text-slate-300">Terms</a>
          <a href="/support" className="hover:text-slate-300">Support</a>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-slate-300">{SUPPORT_EMAIL}</a>
        </nav>
      </footer>

      <AddSlabModal open={addOpen} onClose={() => setAddOpen(false)} limits={data.limits} usedVaults={usedVaults} slabCount={data.slabs.length} onUpgrade={() => { setAddOpen(false); requestUpgrade(); }} />
      <ExtensionTokenModal open={extOpen} onClose={() => setExtOpen(false)} />
      {!twaSession && <UpgradeModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} profile={data.profile} billing={data.billing} demoMode={data.mode === "memory"} />}
      <SlabDetailDrawer slab={selected} quotes={selected ? data.quoteHistory[selected.card_spec_id] ?? [] : []} limits={data.limits} onClose={() => setSelectedId(null)} onUpgrade={requestUpgrade} />
    </div>
  );
}
