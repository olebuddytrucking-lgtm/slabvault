"use client";
import { useState } from "react";
import { Award, Check, CreditCard, Loader2, Sparkles } from "lucide-react";
import { createBillingPortalSession, createCheckoutSession } from "@/app/actions/billing";
import { setDemoTier } from "@/app/actions/watchlist";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useAction } from "@/components/dashboard/use-action";
import { FOUNDING_MEMBER_SEATS, TIER_PRICING } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { TIERS, type DashboardData, type Profile, type Tier } from "@/types/database";

const FEATURES: Record<Tier, string[]> = {
  free: ["Up to 25 slabs", "2 vault locations", "Manual and spreadsheet entry", "Net payout after fees", "3 watchlist alerts"],
  pro: ["Unlimited slabs", "All 5 vaults: PSA, Courtyard, eBay, Fanatics, safe", "Exit-vault optimizer", "CSV tax / cost-basis export", "Insurance PDF report", "25 watchlist alerts"],
  flipper: ["Everything in Collector Pro", "Unlimited watchlist", "Arbitrage scanner (with eBay comps, coming soon)", "Bulk cert import (with PSA lookup, coming soon)", "Instant spread alerts (coming soon)"],
};

export function UpgradeModal({
  open,
  onClose,
  profile,
  billing,
  demoMode,
}: {
  open: boolean;
  onClose: () => void;
  profile: Profile;
  billing: DashboardData["billing"];
  demoMode: boolean;
}) {
  const [loading, setLoading] = useState<Tier | "portal" | null>(null);
  const toast = useToast();
  const { run } = useAction();
  const current = profile.tier;

  async function choose(tier: Tier) {
    if (tier === current) return;
    if (demoMode) {
      run(() => setDemoTier(tier), { success: `Switched to ${TIER_PRICING[tier].label} (demo)`, onSuccess: onClose });
      return;
    }
    if (tier === "free") return openPortal();
    setLoading(tier);
    const res = await createCheckoutSession(billing.prices[tier] ?? tier, profile.id, profile.email ?? "");
    if (res.ok) {
      window.location.href = res.data.url;
      return; // keep spinner while the browser navigates
    }
    toast("error", res.error);
    setLoading(null);
  }

  async function openPortal() {
    setLoading("portal");
    const res = await createBillingPortalSession();
    if (res.ok) {
      window.location.href = res.data.url;
      return;
    }
    toast("info", res.error);
    setLoading(null);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-4xl"
      title="Choose your plan"
      description={
        demoMode
          ? "Demo mode: switching plans is instant so you can test every gate."
          : billing.enabled
            ? "Secure checkout by Stripe. Cancel anytime from the billing portal."
            : "Billing isn't configured on this deployment yet."
      }
    >
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent p-3">
        <Award className="mt-0.5 size-5 shrink-0 text-amber-400" />
        <div className="text-sm">
          <p className="font-semibold text-amber-200">Founding Member Pass</p>
          <p className="text-xs text-slate-300">
            The first {FOUNDING_MEMBER_SEATS} paid members keep today&apos;s price for as long as they stay subscribed, and get a direct line to the founder for feature requests.
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {TIERS.map((t) => {
          const isCurrent = t === current;
          const highlight = t === "flipper";
          return (
            <div
              key={t}
              className={cn(
                "relative flex flex-col rounded-xl border p-4",
                isCurrent ? "border-emerald-500/50 bg-emerald-500/5" : highlight ? "border-amber-500/50 bg-amber-500/[0.04]" : "border-slate-800 bg-slate-950/40",
              )}
            >
              {t !== "free" && (
                <span className="absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  <Sparkles className="size-3" /> Founding Member Pass
                </span>
              )}
              <p className="mt-1 text-sm font-semibold text-slate-100">{TIER_PRICING[t].label}</p>
              <p className="mt-1">
                <span className="text-3xl font-semibold tracking-tight text-slate-50">{TIER_PRICING[t].price.replace("/mo", "")}</span>
                {t !== "free" && <span className="text-sm text-slate-400"> /month</span>}
              </p>
              <p className="mt-1 text-xs text-slate-400">{TIER_PRICING[t].blurb}</p>
              <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-300">
                {FEATURES[t].map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
                    {f}
                  </li>
                ))}
              </ul>
              <Button
                className="mt-5"
                variant={isCurrent ? "secondary" : highlight ? "amber" : "default"}
                disabled={isCurrent || loading !== null || (!demoMode && t !== "free" && !billing.enabled) || (!demoMode && t === "free" && !billing.canManage)}
                onClick={() => choose(t)}
              >
                {loading === t && <Loader2 className="animate-spin" />}
                {isCurrent ? "Current plan" : demoMode ? `Switch to ${TIER_PRICING[t].short}` : t === "free" ? "Downgrade" : `Upgrade to ${TIER_PRICING[t].short}`}
              </Button>
            </div>
          );
        })}
      </div>

      {!demoMode && billing.canManage && (
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={openPortal} disabled={loading !== null}>
            {loading === "portal" ? <Loader2 className="animate-spin" /> : <CreditCard />}Manage billing
          </Button>
        </div>
      )}
    </Dialog>
  );
}
