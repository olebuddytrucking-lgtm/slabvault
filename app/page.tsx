import type { Metadata } from "next";
import { getSessionContext } from "@/lib/data";
import { buildDashboardData } from "@/lib/services/portfolio";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { Home } from "@/components/home/Home";
import { listPublicDeals } from "@/lib/deals/store";
import { isGradeCheckLive, isLegacyModeEnabled } from "@/lib/env";
import { getPublicPricing } from "@/lib/pricing";
import { errorMessage } from "@/lib/utils";
import { isTwaServer } from "@/lib/twa";

export const dynamic = "force-dynamic";

const TITLE = "SlabVault: Every slab. Every vault. One number.";
const DESCRIPTION =
  "Track graded sports cards and Pokémon slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your own safe. See your value, your profit, and where you'd net the most if you sold today.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "SlabVault", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default async function HomePage() {
  const ctx = await getSessionContext();
  const twa = await isTwaServer();
  if (!ctx.authenticated || process.env.SLABVAULT_FORCE_LANDING === "1") {
    const [pricing, deals] = await Promise.all([getPublicPricing(), twa ? Promise.resolve([]) : listPublicDeals(6)]);
    return <Home pricing={pricing} deals={twa ? [] : deals} gradeCheckLive={isGradeCheckLive()} twa={twa} />;
  }

  try {
    const data = await buildDashboardData(ctx.store, ctx.userId, ctx.email);
    return <DashboardShell data={data} twa={twa} legacyEnabled={isLegacyModeEnabled() && !twa} />;
  } catch (err) {
    return (
      <main className="mx-auto max-w-xl p-8">
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6">
          <h1 className="text-lg font-semibold text-rose-300">Couldn&apos;t load your portfolio</h1>
          <p className="mt-2 text-sm text-slate-300">{errorMessage(err)}</p>
          <p className="mt-4 text-xs text-slate-400">
            If you just connected Supabase, make sure you ran <code>supabase/migrations/001_initial_schema.sql</code> and set
            <code> SUPABASE_SERVICE_ROLE_KEY</code>.
          </p>
        </div>
      </main>
    );
  }
}
