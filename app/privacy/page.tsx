import type { Metadata } from "next";
import { LegalShell } from "@/app/legal-shell";

export const metadata: Metadata = { title: "Privacy Policy — SlabVault" };

const CONTACT = "yqpg594g+slabvault@mail.grokbot.com";

export default function PrivacyPage() {
  return (
    <LegalShell title="Privacy Policy" updated="November 29, 2026">
      <p>SlabVault is a graded-card portfolio app. SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company. It helps you track slabs across vaults and estimate what you would take home after fees. This page explains what we collect, why, and how to delete it.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account:</strong> the email address you sign in with. If you use a password, it is stored only as a secure hash by our sign-in provider.</li>
        <li><strong>Your collection:</strong> the cert numbers and card details you add or look up, vault location, cost basis, acquired date, notes, and your watchlist.</li>
        <li><strong>Plan status:</strong> if you subscribe, your plan and a Stripe customer reference. Stripe processes the payment; we never see or store your full card number.</li>
        <li><strong>Grade Check photos (optional):</strong> if you use Grade Check, the front and back photos you take or upload, the card details and prices you type, and the result. We strip location and camera data (EXIF) from photos before storing them, and keep them in private storage that only your account can open.</li>
        <li><strong>Browser extension (optional):</strong> if you connect it, an access token and the slabs you choose to import.</li>
        <li><strong>Basic technical logs:</strong> standard server logs (such as IP address and error details) kept briefly for security and debugging.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the app: show your portfolio, fee math, price alerts you set, and keep you signed in.</li>
        <li>To send emails you asked for: sign-in links, password resets, and watchlist alerts.</li>
        <li>To manage a paid plan if you have one.</li>
        <li>To run Grade Check: we send your cropped card photos to an AI vision model, which scores corners, edges and surface. The photos are used only to produce your result, not to train models or for advertising.</li>
      </ul>

      <h2>Third parties</h2>
      <ul>
        <li><strong>Card and market data:</strong> card details and public market prices may be looked up from PSA and eBay using the card details only. We never log into your vault or marketplace accounts and never hold your cards.</li>
        <li><strong>eBay member data:</strong> SlabVault searches public eBay listings with an application token and does not store eBay member accounts or personal data. We honor eBay Marketplace Account Deletion notifications.</li>
        <li><strong>Service providers:</strong> hosting and AI model routing (Vercel, including Vercel AI Gateway), database, photo storage and sign-in (Supabase), payments (Stripe) and email delivery (Resend). Grade Check photos are processed by the AI model provider selected through Vercel AI Gateway, only to score your card. They process data only to provide their service to us.</li>
        <li><strong>Shared results:</strong> if you tap “Share result”, anyone with that link can see the card photo (front), the estimate and the verdict. Shared pages never show your name, email, fees or back photo. You can stop sharing at any time by deleting the check.</li>
      </ul>

      <h2>What we don’t do</h2>
      <ul>
        <li>We do not sell or rent your personal information.</li>
        <li>We do not show ads or use your data to track you across other companies’ apps or websites.</li>
      </ul>

      <h2>Keeping and deleting your data</h2>
      <p>We keep your data while your account is active. You can delete any slab yourself in the app at any time. To delete your account and all of its data (including Grade Check photos and results) right away, go to <strong>Settings → Delete my account and data</strong>. You can also email <a className="text-emerald-400 underline" href={`mailto:${CONTACT}?subject=Delete%20my%20SlabVault%20account`}>{CONTACT}</a> from the address on your account and we will do it for you. We complete emailed requests within 30 days, except records we must keep for tax or payment law.</p>

      <h2>Age</h2>
      <p>SlabVault is for adults 18 and older. It is not directed at children, and we do not knowingly collect information from anyone under 13.</p>

      <h2>Changes and contact</h2>
      <p>If we change this policy we will update the date above. Questions: <a className="text-emerald-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </LegalShell>
  );
}
