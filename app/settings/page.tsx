import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { isStripeConfigured } from "@/lib/env";
import { gcFontClass } from "@/lib/fonts";
import { loadGradeHome } from "@/lib/services/grade-check";
import { GcShell } from "@/components/grade-check/GcShell";
import { SettingsForms } from "@/components/grade-check/SettingsForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings | SlabVault" };

export default async function SettingsPage() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect("/login");
  const home = await loadGradeHome(ctx.store, ctx.userId, ctx.email);
  const profile = await ctx.store.getProfile(ctx.userId, ctx.email);
  return (
    <div className={`gc ${gcFontClass}`}>
      <GcShell>
        <h1 className="mb-4 pt-2 font-display text-3xl font-bold">Settings</h1>
        <p className="mb-4 text-sm text-gc-muted">{ctx.email} · {profile.tier === "free" ? "Free plan" : profile.tier === "pro" ? "Pro" : "Flipper"}</p>
        <SettingsForms fee={home.settings.default_fee} shipping={home.settings.default_shipping} hasBilling={isStripeConfigured() && Boolean(profile.stripe_customer_id)} demo={ctx.store.mode === "memory"} />
      </GcShell>
    </div>
  );
}
