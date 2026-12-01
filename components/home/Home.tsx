import { homeFontClass } from "@/app/fonts";
import type { Deal } from "@/lib/deals/store";
import type { PublicPricing } from "@/lib/pricing";
import { formatPlanPriceLabel } from "@/lib/price-copy";
import { DashboardPreview } from "@/components/home/DashboardPreview";
import { DealsRadar } from "@/components/home/DealsRadar";
import { Faq } from "@/components/home/Faq";
import { FeatureGrid } from "@/components/home/FeatureGrid";
import { Footer } from "@/components/home/Footer";
import { GradeCheckPanel } from "@/components/home/GradeCheckPanel";
import { Hero, VaultStrip } from "@/components/home/Hero";
import { Nav } from "@/components/home/Nav";
import { Pricing } from "@/components/home/Pricing";
import { SellSection } from "@/components/home/SellSection";
import { container, eyebrow, h2, section } from "@/components/home/ui";

export function Home({ pricing, deals, gradeCheckLive, twa = false }: { pricing: PublicPricing; deals: Deal[]; gradeCheckLive: boolean; twa?: boolean }) {
  return (
    <div className={`vh ${homeFontClass} min-h-screen`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#F2B544] focus:px-4 focus:py-2 focus:text-[#0A0D12]">Skip to content</a>
      <Nav showDeals={!twa && deals.length > 0} twa={twa} />
      <main id="main">
        <Hero twa={twa} />
        <VaultStrip />
        {!twa && <SellSection />}
        <section aria-labelledby="preview-h" className={`${section} bg-[#0D1117]`}>
          <div className={`${container} grid grid-cols-1 gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center`}>
            <div>
              <p className={eyebrow}>Your dashboard</p>
              <h2 id="preview-h" className={h2}>All five locations, one view.</h2>
              <p className="mt-4 max-w-md text-[17px] leading-7 text-[#AEB8C4]">Filter by vault, see value, cost and gain for each, and spot which slabs would net more somewhere else.</p>
            </div>
            <DashboardPreview />
          </div>
        </section>
        <GradeCheckPanel live={gradeCheckLive} />
        {!twa && deals.length > 0 && <DealsRadar deals={deals} />}
        <FeatureGrid twa={twa} />
        {!twa && <Pricing pricing={pricing} />}
        <Faq twa={twa} prices={{ pro: formatPlanPriceLabel(pricing.pro.amount, pricing.pro.interval), flipper: formatPlanPriceLabel(pricing.flipper.amount, pricing.flipper.interval) }} />
      </main>
      <Footer twa={twa} />
    </div>
  );
}
