import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { isStripeConfigured, isSupabaseConfigured } from "@/lib/env";
import { TIER_PRICING } from "@/lib/constants";
import { playSettingsPlanLabel } from "@/lib/tiers";
import { isTwaServer } from "@/lib/twa";
import { SettingsPanel } from "@/components/settings/SettingsPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings — SlabVault", robots: { index: false } };

export default async function SettingsPage() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect("/login");
  const profile = await ctx.store.getProfile(ctx.userId, ctx.email);
  const twa = await isTwaServer();
  const planLine = twa ? playSettingsPlanLabel(profile.tier) : `${TIER_PRICING[profile.tier].label} plan`;
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-slate-200 sm:px-6">
      <Link href="/" className="text-sm text-emerald-400 hover:underline">← Back to my portfolio</Link>
      <h1 className="mt-2 text-3xl font-semibold text-white">Settings</h1>
      <p className="mt-2 text-sm text-slate-400">
        {ctx.email ?? "Demo account"}{planLine ? ` · ${planLine}` : ""}
      </p>
      <SettingsPanel
        hasBilling={isStripeConfigured() && Boolean(profile.stripe_customer_id)}
        demo={!isSupabaseConfigured()}
        paid={profile.tier !== "free"}
      />
      <nav className="mt-12 flex gap-5 border-t border-slate-800 pt-6 text-sm text-slate-400" aria-label="Legal">
        <Link href="/privacy" className="hover:text-slate-200">Privacy</Link>
        <Link href="/delete-account" className="hover:text-slate-200">Delete account</Link>
        <Link href="/terms" className="hover:text-slate-200">Terms</Link>
        <Link href="/support" className="hover:text-slate-200">Support</Link>
      </nav>
    </main>
  );
}
