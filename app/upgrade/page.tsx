import type { Metadata } from "next";
import { getSessionContext } from "@/lib/data";
import { isFoundingConfigured } from "@/lib/env";
import { getPublicPricing } from "@/lib/pricing";
import { gcFontClass } from "@/lib/fonts";
import { GcShell } from "@/components/grade-check/GcShell";
import { Paywall } from "@/components/grade-check/Paywall";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Upgrade | SlabVault" };

export default async function UpgradePage() {
  const ctx = await getSessionContext();
  const pricing = await getPublicPricing();
  const tier = ctx.authenticated ? (await ctx.store.getProfile(ctx.userId, ctx.email)).tier : "free";
  // Founding banner only when FOUNDING_PRICE_ID is set (Trever sets the price).
  const founding = isFoundingConfigured() ? { seatsLeft: pricing.foundingSeatsLeft } : null;
  return (
    <div className={`gc ${gcFontClass}`}>
      <GcShell signedIn={ctx.authenticated}>
        <Paywall pro={pricing.pro} flipper={pricing.flipper} tier={tier} signedIn={ctx.authenticated} founding={founding} />
      </GcShell>
    </div>
  );
}
