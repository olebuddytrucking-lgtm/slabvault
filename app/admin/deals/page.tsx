import { requireAdminPage } from "@/lib/admin";
import { DEAL_PLATFORM_LABELS } from "@/lib/affiliate";
import { clickCounts, discountPct, enabledPlatforms, listAllDeals } from "@/lib/deals/store";
import { isEbayDealsEnabled, isFanaticsDealsEnabled } from "@/lib/env";
import { formatUsd } from "@/lib/utils";
import { DealForm, DealRow } from "@/components/admin/DealForm";

export const dynamic = "force-dynamic";

export default async function AdminDeals() {
  await requireAdminPage("/admin/deals");
  const [deals, clicks] = await Promise.all([listAllDeals(), clickCounts()]);
  const enabled = enabledPlatforms();
  const now = Date.now();
  return (
    <>
      <h1 className="text-2xl font-semibold text-white">Deals radar</h1>
      <ul className="mt-2 space-y-1 text-sm text-slate-400">
        <li>eBay deals: {isEbayDealsEnabled() ? "shown (EPN_CAMPAIGN_ID set)" : "hidden until EPN_CAMPAIGN_ID is set"}</li>
        <li>Fanatics Collect deals: {isFanaticsDealsEnabled() ? "shown" : "off until Impact approval (FANATICS_DEALS_ENABLED=true)"}</li>
        <li>The homepage section hides itself when no active deal is on an enabled platform.</li>
      </ul>
      <DealForm />
      <h2 className="mt-10 text-lg font-semibold text-white">All deals</h2>
      {deals.length === 0 ? (
        <p className="mt-2 text-sm text-slate-400">No deals yet.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {deals.map((d) => {
            const live = d.is_active && new Date(d.expires_at).getTime() > now;
            const pct = discountPct(d);
            return (
              <DealRow
                key={d.id}
                deal={{ id: d.id, title: d.title, price: d.price, recent_sales_median: d.recent_sales_median, median_source: d.median_source, is_active: d.is_active }}
                summary={`${d.grader} ${d.grade} · ${DEAL_PLATFORM_LABELS[d.platform]} · ${formatUsd(d.price)}${pct != null ? ` · ${pct}% under recent sales` : ""} · ${clicks[d.id] ?? 0} clicks (30d)`}
                status={!enabled.includes(d.platform) ? "hidden (platform off)" : live ? `live until ${new Date(d.expires_at).toLocaleDateString("en-US", { timeZone: "America/Phoenix" })}` : d.is_active ? "expired" : "inactive"}
              />
            );
          })}
        </div>
      )}
    </>
  );
}
