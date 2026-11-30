import type { Metadata } from "next";
import Link from "next/link";
import { Vault } from "lucide-react";
import { PublicFeeCalculator } from "@/components/calculator/PublicFeeCalculator";
import { FEES_LAST_CHECKED, MOVE_IN_ESTIMATE_LABEL, PLATFORM_FEES, tierRuleText } from "@/config/fees";
import { DEFAULT_FEE_RULES, PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/constants";
import { calculateNetLiquidation, findOptimalExitVault } from "@/lib/services/fee-engine";
import { siteUrl } from "@/lib/site";
import { formatUsd } from "@/lib/utils";
import type { VaultFeeRule } from "@/types/database";

export const revalidate = 3600;

const TITLE = "PSA Vault vs eBay Vault vs Courtyard Fees: Trading Card Seller Fee Calculator";
const DESCRIPTION =
  "Free calculator comparing PSA Vault, eBay Vault, Courtyard buyback, Fanatics Collect and eBay self-ship seller fees. Enter a sale price and see your true net take-home payout and the best exit platform for graded sports cards and Pokémon slabs.";
const PATH = "/calculator";
const APP_URL = siteUrl();

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "PSA Vault vs eBay Vault fees",
    "trading card seller fee calculator",
    "Courtyard buyback fee calculator",
    "Fanatics Collect fees",
    "PSA Vault seller fee",
    "eBay graded card fees",
    "Pokemon slab fees",
    "sports card net payout calculator",
  ],
  alternates: { canonical: PATH },
  openGraph: {
    type: "website",
    url: PATH,
    title: "Trading Card Seller Fee & Net Payout Calculator (PSA Vault, eBay Vault, Courtyard)",
    description: DESCRIPTION,
    siteName: "SlabVault",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "SlabVault" }],
  },
  twitter: { card: "summary_large_image", title: "Slab Fee & Net Payout Calculator", description: DESCRIPTION, images: ["/twitter-image"] },
  robots: { index: true, follow: true },
};

/** One fee source for the calculator and the homepage: config/fees.ts (via DEFAULT_FEE_RULES). */
async function loadFeeRules(): Promise<VaultFeeRule[]> {
  return DEFAULT_FEE_RULES;
}
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function feeSummary(r: VaultFeeRule) {
  const base = `${(r.seller_fee_pct * 100).toFixed(2).replace(/\.00$/, "")}%`;
  const tier =
    r.high_value_threshold != null && r.high_value_fee_pct != null
      ? `, ${(r.high_value_fee_pct * 100).toFixed(2).replace(/\.00$/, "")}% at ${formatUsd(r.high_value_threshold, { whole: true })}+`
      : "";
  const extras = [r.flat_fee > 0 && `${formatUsd(r.flat_fee)} flat fee`, r.shipping_deduction > 0 && `${formatUsd(r.shipping_deduction)} shipping`, r.withdrawal_fee > 0 && `${formatUsd(r.withdrawal_fee)} to withdraw`]
    .filter(Boolean)
    .join(", ");
  return `${base}${tier}${extras ? `; ${extras}` : ""}`;
}

export default async function CalculatorPage() {
  const rules = await loadFeeRules();
  const byCode = Object.fromEntries(rules.map((r) => [r.vault_code, r]));
  const at1000 = (code: VaultFeeRule["vault_code"]) => formatUsd(calculateNetLiquidation(1000, code, rules).netPayout);
  // Same numbers as the main table's default view: a $1,000 slab starting in your safe, after move costs.
  const fromSafe = Object.fromEntries(findOptimalExitVault(1000, "physical", rules).options.map((o) => [o.vaultCode, o]));

  const faqs = [
    {
      q: "What are PSA Vault seller fees vs eBay Vault fees?",
      a: `In SlabVault's current schedule, PSA Vault charges ${byCode.psa_vault ? feeSummary(byCode.psa_vault) : "a tiered seller fee"}, and eBay Vault charges ${byCode.ebay_vault ? feeSummary(byCode.ebay_vault) : "a tiered final value fee"}. On a $1,000 sale that nets about ${at1000("psa_vault")} in PSA Vault vs ${at1000("ebay_vault")} in eBay Vault.`,
    },
    {
      q: "How much does Courtyard take on a buyback?",
      a: `The calculator models Courtyard at ${byCode.courtyard ? feeSummary(byCode.courtyard) : "a flat marketplace fee"}, so a $1,000 sale nets about ${at1000("courtyard")}. Sending a slab into Courtyard first adds insured shipping, which the calculator includes when it's in another vault or your safe.`,
    },
    {
      q: "Is it cheaper to sell a slab from my safe on eBay?",
      a: `Selling it yourself on eBay is modeled at ${byCode.physical ? feeSummary(byCode.physical) : "eBay's standard trading card fee plus shipping"}, about ${at1000("physical")} net on $1,000. Vault platforms often net more on higher-value cards, but moving a slab costs withdrawal and shipping, so check the table for your price.`,
    },
    {
      q: "Do these fees differ for Pokémon cards vs sports cards?",
      a: "Not in the schedules this calculator uses: graded Pokémon / TCG slabs and graded sports cards are charged the same seller fee tiers on these platforms. Always confirm current terms with each platform before you sell.",
    },
  ];

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: "Cross-Vault Slab Fee & Net Payout Calculator",
      url: `${APP_URL}${PATH}`,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Any (web browser)",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      description: DESCRIPTION,
      featureList: [
        "Compare PSA Vault, eBay Vault, Courtyard, Fanatics Collect and eBay self-ship fees",
        "True net take-home payout after seller, shipping and withdrawal fees",
        "Best exit platform recommendation including transfer costs",
        "Net profit and ROI from your cost basis",
      ],
      creator: { "@type": "Person", name: "Trever Guilbeau" },
      publisher: { "@type": "Organization", name: "SlabVault", url: APP_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 pb-20 pt-6 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <nav className="mb-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-semibold text-slate-50">
          <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30"><Vault className="size-4" /></span>
          SlabVault
        </Link>
        <Link href="/?ref=calculator-nav" className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800">Track my slabs free</Link>
      </nav>

      <header className="mb-6 max-w-3xl">
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-emerald-400">Free tool · no sign-up</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">Cross-Vault Slab Fee &amp; Net Payout Calculator</h1>
        <p className="mt-3 text-base text-slate-300">
          Compare <strong className="text-slate-100">PSA Vault vs eBay Vault fees</strong>, Courtyard buyback fees, Fanatics Collect and selling on eBay yourself, all side by side. Enter a sale price to see what you actually take home after seller fees, shipping and withdrawal costs, and which platform pays the most.
        </p>
      </header>

      <PublicFeeCalculator feeRules={rules} />

      <section className="mt-14 grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-50">Fee schedule used by this calculator</h2>
          <p className="mt-1 text-sm text-slate-400">Seller fee tiers and deductions per platform. Fees change, so verify with each platform.</p>
          <p className="mt-1 text-sm font-medium text-slate-300">Fees last checked: {fmtDate(FEES_LAST_CHECKED)}</p>
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr><th className="p-3">Platform</th><th className="p-3">Fees</th><th className="p-3 text-right">Net on $1,000 from your safe</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {rules.map((r) => (
                  <tr key={r.vault_code}>
                    <td className="p-3 font-medium text-slate-200">{PLATFORM_FEES[r.vault_code].exitLabel}</td>
                    <td className="p-3 text-slate-400">
                      <span className="block text-slate-300">Seller fee: {tierRuleText(r.vault_code)}</span>
                      {r.shipping_deduction > 0 && <span className="block">Shipping to buyer: {formatUsd(r.shipping_deduction)}</span>}
                      {r.withdrawal_fee > 0 && <span className="block">To withdraw from here: {formatUsd(r.withdrawal_fee)}</span>}
                      {PLATFORM_FEES[r.vault_code].moveInCost > 0 && (
                        <span className="block">To move a slab in: {PLATFORM_FEES[r.vault_code].moveInEstimated ? MOVE_IN_ESTIMATE_LABEL : formatUsd(PLATFORM_FEES[r.vault_code].moveInCost)}</span>
                      )}
                    </td>
                    <td className="tabular p-3 text-right text-slate-100">
                      {formatUsd(fromSafe[r.vault_code]?.netAfterTransfer ?? 0)}
                      {(fromSafe[r.vault_code]?.transferCost ?? 0) > 0 && <span className="block text-[11px] text-slate-400">after {formatUsd(fromSafe[r.vault_code]?.transferCost ?? 0)} move</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h2 className="text-xl font-semibold text-slate-50">Trading card seller fees: FAQ</h2>
          <div className="mt-4 space-y-3">
            {faqs.map((f) => (
              <details key={f.q} className="group rounded-xl border border-slate-800 bg-slate-900/60 p-4" open>
                <summary className="cursor-pointer list-none font-medium text-slate-100">{f.q}</summary>
                <p className="mt-2 text-sm text-slate-400">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer className="mt-16 text-center text-xs text-slate-600">
        SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company. Informational only, not financial advice.
        <span className="mt-2 block">
          Support: <a className="hover:text-slate-400 hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> · Privacy: <a className="hover:text-slate-400 hover:underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>
        </span>
      </footer>
    </main>
  );
}
