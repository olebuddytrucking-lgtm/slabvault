import Link from "next/link";
import { DEAL_PLATFORM_LABELS } from "@/lib/affiliate";
import { discountPct, type Deal } from "@/lib/deals/store";
import { formatUsd } from "@/lib/utils";
import { container, eyebrow, h2, section } from "@/components/home/ui";

export const PAID_LINK_DISCLOSURE = "Paid links: SlabVault earns a commission if you buy through these links. It never changes the price you pay.";

const GRADIENTS = [
  "linear-gradient(135deg,#ff8a4c,#c2185b 50%,#3b1f6b)",
  "linear-gradient(140deg,#4fd1c5,#2b6cb0 55%,#1a202c)",
  "linear-gradient(130deg,#f6e05e,#ed8936 45%,#2d3748)",
  "linear-gradient(135deg,#9f7aea,#553c9a 50%,#1a202c)",
  "linear-gradient(140deg,#68d391,#2f855a 55%,#1a202c)",
  "linear-gradient(130deg,#fc8181,#9b2c2c 50%,#1a202c)",
];

function DealCard({ deal, i }: { deal: Deal; i: number }) {
  const pct = discountPct(deal);
  return (
    <a
      href={`/go/${deal.id}?s=home`}
      target="_blank"
      rel="sponsored nofollow noopener"
      className="group flex flex-col rounded-2xl border border-[#2A313C] bg-[#11161D] p-4 transition-colors hover:border-[#F2B544]"
      aria-label={`${deal.title}, ${deal.grader} ${deal.grade}, ${formatUsd(deal.price)} on ${DEAL_PLATFORM_LABELS[deal.platform]} (paid link, opens in a new tab)`}
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl" style={{ background: GRADIENTS[i % GRADIENTS.length] }} aria-hidden="true">
        <div className="absolute inset-4 rounded-lg border border-white/25" />
      </div>
      <p className="mt-3 line-clamp-2 text-[15px] font-semibold text-[#E6EDF3]">{deal.title}</p>
      <p className="mt-1 text-sm text-[#9BA7B4]">{deal.grader} {deal.grade} · {DEAL_PLATFORM_LABELS[deal.platform]}</p>
      <div className="mt-auto pt-3">
        <p className="font-display tabular text-2xl font-semibold text-[#E6EDF3]">{formatUsd(deal.price)}</p>
        {pct != null && (
          <>
            <p className="text-sm font-semibold text-[#6FDD8B]">{pct}% under recent sales</p>
            <p className="text-xs text-[#9BA7B4]">based on recent sales</p>
          </>
        )}
      </div>
    </a>
  );
}

/** Hidden entirely when there are no active deals on an enabled platform. */
export function DealsRadar({ deals }: { deals: Deal[] }) {
  if (!deals.length) return null;
  return (
    <section id="deals" className={`${section} scroll-mt-20 bg-[#0D1117]`}>
      <div className={container}>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className={eyebrow}>Deals radar</p>
            <h2 className={h2}>Slabs listed under what they sell for</h2>
          </div>
          <Link href="/login" className="inline-flex min-h-12 items-center font-semibold text-[#F2B544] hover:text-[#FFD27A]">Set alerts for your want list →</Link>
        </div>
        <p className="mt-6 rounded-xl border border-[#2A313C] bg-[#11161D] px-4 py-3 text-[15px] text-[#E6EDF3]">{PAID_LINK_DISCLOSURE}</p>
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {deals.map((d, i) => <DealCard key={d.id} deal={d} i={i} />)}
        </div>
        <p className="mt-4 text-xs text-[#9BA7B4]">SlabVault never sells, holds or ships cards. Listings are on other sites; check the listing before you buy.</p>
      </div>
    </section>
  );
}
