import Link from "next/link";
import { Award, Lock } from "lucide-react";
import { FOUNDING_MEMBER_SEATS, TIER_PRICING } from "@/lib/constants";
import type { PublicPricing } from "@/lib/pricing";
import { formatPlanPriceLabel, foundingPriceLockSentence } from "@/lib/price-copy";
import { COMING_SOON_FEATURES, PLAN_FEATURES } from "@/lib/plan-features";
import { PlanFeatureList } from "@/components/ui/plan-features";
import { btnGold, btnOutline, container, eyebrow, h2, section } from "@/components/home/ui";
import { VALUE_SOURCE_SENTENCE } from "@/lib/value-source";

export function Pricing({ pricing }: { pricing: PublicPricing }) {
  const seats = pricing.foundingSeatsLeft;
  const showFounding = seats == null || seats > 0;
  const proPrice = formatPlanPriceLabel(pricing.pro.amount, pricing.pro.interval);
  const flipperPrice = formatPlanPriceLabel(pricing.flipper.amount, pricing.flipper.interval);
  const plans = [
    { id: "free", name: TIER_PRICING.free.label, price: "$0", note: "forever", cta: { label: "Start free", href: "/login" }, features: PLAN_FEATURES.free, highlight: false },
    { id: "pro", name: TIER_PRICING.pro.label, price: pricing.pro.amount, note: `per ${pricing.pro.interval}`, cta: { label: `Get ${TIER_PRICING.pro.label}`, href: "/checkout?plan=pro" }, features: PLAN_FEATURES.pro, highlight: true },
    { id: "flipper", name: TIER_PRICING.flipper.label, price: pricing.flipper.amount, note: `per ${pricing.flipper.interval}`, cta: { label: `Get ${TIER_PRICING.flipper.label}`, href: "/checkout?plan=flipper" }, features: PLAN_FEATURES.flipper, highlight: false },
  ] as const;

  return (
    <section id="pricing" className={`${section} scroll-mt-20 bg-[#0D1117]`}>
      <div className={container}>
        <p className={eyebrow}>Pricing</p>
        <h2 className={h2}>Start free. Upgrade when your collection does.</h2>
        <p className="mt-3 text-[17px] text-[#AEB8C4]">Cancel anytime. Anything marked coming soon is included in your plan when it ships.</p>
        <p className="mt-2 text-[15px] text-[#AEB8C4]">{VALUE_SOURCE_SENTENCE}</p>
        <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className={`flex flex-col rounded-3xl border p-6 sm:p-7 ${p.highlight ? "border-[#F2B544] bg-[#161B22] shadow-[0_0_0_1px_rgba(242,181,68,0.25)]" : "border-[#2A313C] bg-[#11161D]"}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-lg font-semibold">{p.name}</p>
                {p.highlight && <span className="rounded-full bg-[#F2B544] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#0A0D12]">Most popular</span>}
              </div>
              <p className="mt-3"><span className="font-display text-4xl font-bold tracking-tight">{p.price}</span> <span className="text-sm text-[#9BA7B4]">{p.note}</span></p>
              <PlanFeatureList features={[...p.features]} tone="vault" className="mt-6 flex-1" />{" "}
              {p.id === "free" || pricing.billingEnabled ? (
                <Link href={p.cta.href} className={`${p.highlight ? btnGold : btnOutline} mt-7`} data-plan={p.id}>{p.cta.label}</Link>
              ) : (
                <span className={`${btnOutline} mt-7 cursor-not-allowed opacity-50`}>Coming soon</span>
              )}{" "}
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-[#9BA7B4]"><Lock className="size-3.5" aria-hidden />Secure checkout by Stripe. Prices in USD. You&apos;ll create a free account first so your plan is attached to it.</p>

        {showFounding && (
          <div id="founding" className="mt-10 scroll-mt-20 rounded-3xl border border-[#F2B544]/60 bg-[linear-gradient(120deg,rgba(242,181,68,0.22),rgba(242,181,68,0.06)_45%,rgba(17,22,29,1))] p-6 sm:p-9">
            <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#FFD27A]"><Award className="size-4" aria-hidden />Founding Members</p>
                <h3 className="font-display mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Lock today&apos;s price for as long as you stay subscribed</h3>
                <p className="mt-3 text-[17px] text-[#E6EDF3]">{foundingPriceLockSentence(proPrice, flipperPrice)} Plus a direct line to the founder. First {FOUNDING_MEMBER_SEATS} paid members only.</p>
                {seats != null && (
                  <p className="mt-4 text-base font-semibold text-[#FFD27A]" data-seats-source="stripe" data-checked-at={pricing.foundingCheckedAt ?? undefined}>
                    {seats} of {FOUNDING_MEMBER_SEATS} spots left.{" "}
                    <span className="mt-1 block text-xs font-normal text-[#AEB8C4]">Live count. A spot reopens if a Founding Member cancels.</span>
                  </p>
                )}
                <div className="mt-5 rounded-2xl border border-[#2A313C] bg-[#0A0D12]/70 p-4">
                  <p className="text-sm font-semibold text-[#E6EDF3]">Working today: portfolio, P&amp;L, net payout after fees, spreadsheet import, CSV export and insurance PDF.</p>
                  <p className="mt-1 text-xs text-[#9BA7B4]">Not built yet. Each is included in your plan at no extra cost when it ships:</p>
                  <PlanFeatureList features={COMING_SOON_FEATURES} compact tone="vault" className="mt-3" />
                </div>
              </div>
              {pricing.billingEnabled && (
                <div className="flex shrink-0 flex-col gap-3">
                  <Link href="/checkout?plan=pro" className={btnGold}>{TIER_PRICING.pro.label} · {proPrice}</Link>
                  <Link href="/checkout?plan=flipper" className={btnOutline}>{TIER_PRICING.flipper.label} · {flipperPrice}</Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {" "}
    </section>
  );
}
