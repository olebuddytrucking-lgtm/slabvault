import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/app/legal-shell";
import { SUPPORT_EMAIL } from "@/lib/constants";
import { isTwaServer } from "@/lib/twa";
import { VALUE_SOURCE_SENTENCE_SHARED } from "@/lib/value-source";

export const metadata: Metadata = {
  title: "Terms of Use — SlabVault",
  description: "The terms for using SlabVault, the graded-card portfolio tracker operated by Trever Guilbeau Consulting LLC.",
  alternates: { canonical: "/terms" },
  openGraph: { type: "website", url: "/terms", siteName: "SlabVault", images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "SlabVault" }], title: "Terms of Use — SlabVault", description: "The terms for using SlabVault, the graded-card portfolio tracker operated by Trever Guilbeau Consulting LLC." },
};

const CONTACT = SUPPORT_EMAIL;

// Draft, pending legal review. Plain-language terms written for a small software
// business; have a licensed Arizona attorney review before relying on them.

export default async function TermsPage() {
  const twa = await isTwaServer();
  return (
    <LegalShell title="Terms of Use" updated="December 4, 2026">
      <p>
        These terms are an agreement between you and Trever Guilbeau Consulting LLC, an Arizona limited liability company (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;), which operates SlabVault. By creating an account or using SlabVault you agree to them. If you don&apos;t agree, please don&apos;t use the service.
      </p>

      <h2>1. What SlabVault is</h2>
      <p>SlabVault is a portfolio and fee-math tool for graded trading cards. Values, comps, fee estimates and arbitrage spreads are informational. They are not an offer to buy or sell cards, financial, investment or tax advice, an appraisal, or a guarantee of what you will receive if you sell. {VALUE_SOURCE_SENTENCE_SHARED} Always check current fees and listings yourself before you trade.</p>

      <h2>2. Your account</h2>
      <p>You must be 18 or older. You are responsible for the cert numbers and details you enter and for keeping your sign-in secure. Don&apos;t misuse the service, scrape it, interfere with it, or try to access other people&apos;s data.</p>

      <h2>3. Paid plans, billing and refunds</h2>
      <ul>
        <li>Paid plans are billed in advance through Stripe and renew automatically each billing period until you cancel.</li>
        <li>{twa ? `You can cancel anytime by emailing ${CONTACT}. Cancellation stops the next renewal; you keep access until the end of the period you already paid for.` : "You can cancel anytime in Settings → Manage billing. Cancellation stops the next renewal; you keep access until the end of the period you already paid for."}</li>
        <li><strong>Refunds:</strong> no refunds or credits for partial periods, except where required by law.</li>
        {!twa && <li>Founding Member pricing stays the same for as long as you stay subscribed. If your subscription ends, your Founding spot opens up for someone else and the current price applies if you subscribe again.</li>}
        <li>Features marked &ldquo;Coming soon&rdquo; are not available yet. They are included in your plan when they ship, but we can&apos;t promise a date, and a coming-soon feature is not a reason for a refund unless the law requires one.</li>
        <li>If we change a plan&apos;s price, we&apos;ll tell you by email at least 30 days before it applies to your next renewal, and you can cancel before then.{!twa && " The one exception is Founding Member pricing: it is not changed by this clause and stays the same for as long as you stay subscribed, as described above."}</li>
        <li>If a plan is bought through an app store, that store&apos;s purchase and refund terms apply.</li>
      </ul>

      <h2>4. Third-party data</h2>
      <p>Price data in SlabVault currently comes from what users enter (sales you and other collectors add). PSA and eBay data will be added when available. Card details and other data may come from PSA, eBay and other sources. We aren&apos;t affiliated with or endorsed by them, and their data can be delayed or wrong.</p>

      <h2>5. Grade estimates</h2>
      <p>Grade Check and any other grade estimate SlabVault shows is an automated opinion based on your photos. It is an estimate only, not a promise or prediction of the grade PSA, BGS, SGC, CGC or any other grader will give, and not an appraisal. Photo quality, lighting and defects a camera can&apos;t see all affect the result. You decide whether to submit a card for grading, and we aren&apos;t responsible for grading fees, outcomes or the value of a graded card.</p>

      <h2>6. Affiliate links and deals</h2>
      <p>Some links on SlabVault, including in the Deals radar, are paid (affiliate) links. If you buy through one, we may earn a commission from the marketplace. It never changes the price you pay. SlabVault never sells, holds or ships cards; every purchase happens on the other site under that site&apos;s terms. A listing&apos;s price or availability can change at any time, and a &ldquo;% under recent sales&rdquo; figure is shown only when it&apos;s based on a recorded recent-sales source. Check the listing before you buy.</p>

      <h2>7. Intellectual property</h2>
      <p>SlabVault, its software, design, text, logos and fee data are owned by Trever Guilbeau Consulting LLC or its licensors and are protected by law. We give you a personal, non-exclusive, non-transferable right to use SlabVault while these terms apply. You keep ownership of the collection data you enter, and you give us permission to store and process it only to run the service for you. If you send us feedback or ideas, we may use them without owing you anything.</p>

      <h2>8. Termination</h2>
      <p>You can stop using SlabVault at any time and can delete your account yourself in Settings → Delete my account. We may suspend or end your access if you break these terms, misuse the service, or fail to pay, or if we stop offering SlabVault; where reasonable we&apos;ll give notice first. When your account ends, your right to use SlabVault ends, and we delete your data as described in the <Link className="text-emerald-400 underline" href="/privacy">Privacy Policy</Link>. Sections 5, 7, 8, 9, 10, 11 and 12 survive termination.</p>

      <h2>9. Disclaimer</h2>
      <p>SlabVault is provided &ldquo;as is&rdquo; and &ldquo;as available,&rdquo; without warranties of any kind, express or implied, including fitness for a particular purpose, accuracy and non-infringement, to the extent the law allows.</p>

      <h2>10. Limitation of liability</h2>
      <p>To the extent the law allows: we are not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, trading losses, or decisions you make using the app; and our total liability for all claims about SlabVault is limited to the greater of (a) the fees you paid us in the 12 months before the claim arose or (b) US$100. Some places don&apos;t allow these limits, so they may not fully apply to you.</p>

      <h2>11. Disputes</h2>
      <p>Before filing any claim, please email us at the address below and give us 30 days to try to resolve it informally. If we can&apos;t, the dispute will be resolved in the state or federal courts located in Maricopa County, Arizona, and you and we consent to the jurisdiction of those courts. Either of us may instead bring an individual claim in small-claims court if it qualifies.</p>

      <h2>12. Governing law</h2>
      <p>These terms are governed by the laws of the State of Arizona, USA, without regard to its conflict-of-law rules.</p>

      <h2>13. Changes to these terms</h2>
      <p>We may update these terms. For material changes we&apos;ll email account holders and show a notice in the app at least 30 days before the changes take effect, and update the date above. If you keep using SlabVault after that, the new terms apply; if you don&apos;t agree, you can cancel and delete your account before they take effect.</p>

      <h2>14. Contact</h2>
      <p>Questions about these terms: <a className="text-emerald-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </LegalShell>
  );
}
