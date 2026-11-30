import type { Metadata } from "next";
import { LegalShell } from "@/app/legal-shell";

export const metadata: Metadata = { title: "Terms — SlabVault" };

const CONTACT = "yqpg594g+slabvault@mail.grokbot.com";

export default function TermsPage() {
  return (
    <LegalShell title="Terms of Use" updated="November 29, 2026">
      <p>SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;). By using SlabVault you agree to these terms with Trever Guilbeau Consulting LLC.</p>
      <h2>What SlabVault is</h2>
      <p>SlabVault is a portfolio and fee-math tool. Values, comps, fee estimates and arbitrage spreads are informational. They are not an offer to buy or sell cards, financial or tax advice, or a guarantee of what you will receive if you sell. Always check current fees and listings yourself before you trade.</p>
      <h2>Grade Check estimates</h2>
      <p>Grade Check gives an estimate from your photos, shown as a likely grade range with a confidence level. It is not a promise of what PSA or any other grading company will give your card, and the verdict (grade it, sell raw or keep) is a suggestion based on the prices, fees and shipping you enter. Prices are recent sales and can change. You decide whether to grade or sell. Photos you upload must be of cards you own or have permission to photograph.</p>
      <h2>Your account</h2>
      <p>You must be 18 or older. You are responsible for the cert numbers and details you enter and for keeping your sign-in secure. Don’t misuse the service, scrape it, or try to access other people’s data.</p>
      <h2>Paid plans</h2>
      <p>Payments are processed by Stripe. Paid plans renew automatically until you cancel. You can cancel any time from Settings (Stripe billing portal) and keep access until the end of the period you paid for. Founding Member pricing stays the same for as long as your subscription stays active. If a plan is bought through an app store, that store’s purchase and refund terms apply.</p>
      <h2>Third-party data</h2>
      <p>Card and price data may come from PSA, eBay and other sources. SlabVault isn&apos;t affiliated with or endorsed by PSA, eBay, Courtyard or Fanatics, and their data can be delayed or wrong.</p>
      <h2>Deleting your data</h2>
      <p>You can delete your account and all of its data, including Grade Check photos and results, at any time from Settings → Delete my account and data, or by emailing us.</p>
      <h2>Liability</h2>
      <p>SlabVault is provided “as is.” To the extent the law allows, we are not liable for trading losses or decisions made using the app.</p>
      <h2>Contact</h2>
      <p>Questions: <a className="text-emerald-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </LegalShell>
  );
}
