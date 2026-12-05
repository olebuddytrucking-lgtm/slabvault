import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/app/legal-shell";
import { PRIVACY_EMAIL } from "@/lib/constants";
import { isLegacyModeEnabled } from "@/lib/env";
import { MAX_SALE_AGE_DAYS, MIN_ACCOUNT_AGE_DAYS, REPORTS_TO_HIDE } from "@/config/pricing-pool";

export const metadata: Metadata = {
  title: "Privacy Policy — SlabVault",
  description: "What SlabVault collects, why, who processes it, and how to delete your account and data yourself.",
  alternates: { canonical: "/privacy" },
  openGraph: { type: "website", url: "/privacy", siteName: "SlabVault", images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "SlabVault" }], title: "Privacy Policy — SlabVault", description: "What SlabVault collects, why, who processes it, and how to delete your account and data yourself." },
};

const CONTACT = PRIVACY_EMAIL;

export default function PrivacyPage() {
  const legacy = isLegacyModeEnabled();
  return (
    <LegalShell title="Privacy Policy" updated="December 4, 2026">
      <p>SlabVault is a graded-card portfolio app operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company. It helps you track slabs across vaults and estimate what you would take home after fees. This page explains what we collect, why, and how to delete it.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account:</strong> the email address you sign in with. If you use a password, it is stored only as a secure hash by our sign-in provider.</li>
        <li><strong>Your collection:</strong> the cert numbers and card details you add, vault location, acquired date, notes, your watchlist, and daily snapshots of your portfolio totals. This includes user-entered financial information: cost basis and the values you set (or the sales-based values we calculate) so we can show profit and net payout after fees.</li>
        <li><strong>Sales you enter (shared anonymously):</strong> if you add a sold price for a card (price, sale date and an optional link), that price and date join a shared pool used to calculate values for everyone who has the same card, grade and grader. Other users see only the price and date, never your name, email, account or link. We store which account added each sale so you can see and delete your own entries, to enforce entry limits, to count each collector once, to check the account is old enough to count, and to remove abuse; deleting a sale, or your account, removes it from the pool. If you report someone else&apos;s sale, we store your account with the report so we can review it; the person who added the sale isn&apos;t told who reported it.</li>
        <li><strong>Want list:</strong> the cards, grades, max prices and notes you save, and your price alert settings (the under-value percentage and whether you want price alert emails). Price alert emails are not being sent yet.</li>
        {legacy && <li><strong>Legacy Mode (website only, optional):</strong> the names, relationships and optional emails of the people you list, your notes, Keep or Sell choices, where each slab is (including which account email holds it and where it is in a home safe), and your &ldquo;start here&rdquo; note and attorney or executor details. See &ldquo;Legacy Mode&rdquo; below.</li>}
        <li><strong>Slab Scan:</strong> when you scan a slab label, the camera image is read on your device to find the barcode or QR code. We don&apos;t upload or keep the image; only the cert number you confirm is saved.</li>
        <li><strong>Plan status:</strong> if you subscribe, your plan and a Stripe customer reference. Stripe processes the payment; we never see or store your full card number.</li>
        <li><strong>Browser extension (optional):</strong> if you connect it, an access token and the slabs you choose to import.</li>
        <li><strong>Grade Check photos (when Grade Check launches):</strong> the card photos you take and the condition estimate made from them. See &ldquo;Photos and AI analysis&rdquo; below.</li>
        <li><strong>Grade Check waitlist:</strong> if you ask to be notified, we store the email address you enter, when you joined, the page you signed up from, and your account id if you were signed in. A &ldquo;notified at&rdquo; time is stored if we have already sent the launch email. We use this only to email you once when Grade Check launches. We keep the entry until the program ends or you ask us to delete it (including when you delete your account).</li>
        <li><strong>Play tester waitlist:</strong> if you join the testers list on the <Link className="text-emerald-400 underline" href="/get">Get the app</Link> page, we store the email address you enter, when you joined, and that you signed up from that page. We use it only to email you an invite when Android closed testing is open. We keep the entry until the testing program ends or you ask us to delete it (including when you delete your account).</li>
        <li><strong>Deal link clicks:</strong> when you click a deal, we record which deal, which part of the site it was on, the time, and your account id if you&apos;re signed in. SlabVault doesn&apos;t store your IP with deal clicks; our host&apos;s short-lived logs (1 hour) may include it.</li>
        <li><strong>Basic technical logs and sign-in session data:</strong> our hosting and sign-in providers record limited technical data, which can include your IP address, for security and debugging. We do not write IP addresses into our own application tables. On our current plans the retention is:
          <ul>
            <li><strong>Vercel</strong> (hosting): runtime and request logs can include your IP address (Vercel can match logs to a request by IP address and browser). On our current Hobby plan, runtime logs are kept for 1 hour. We have not enabled Observability Plus (which would keep them for 30 days) and we have not configured any log drains that would keep them longer.</li>
            <li><strong>Supabase</strong> (database and sign-in): API/edge (API Gateway) logs record the client IP (the <code>cf-connecting-ip</code> header) and are kept for 1 day on our current Free plan. Auth audit logs are kept for 24 hours; they can include an IP address for some events (for example MFA), though most sign-in events do not. In addition, when you sign in, Supabase stores the IP address on your login session and keeps it until that session ends (you sign out, the session expires, or your account is deleted).</li>
          </ul>
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the app: show your portfolio, fee math, price alerts you set, and keep you signed in.</li>
        <li>To send emails you asked for: sign-in links and password resets.</li>
        <li>To manage a paid plan if you have one.</li>
        <li>To count visits and which pages are viewed, using Vercel Web Analytics, a cookieless first-party service. The data is aggregated, is not used to identify you, and is not used for advertising or cross-site tracking.</li>
      </ul>

      <h2>Sales you enter are shared anonymously</h2>
      <p>When you add a sold price for a card, other SlabVault users can see it as a price and a date only. They never see who added it, and they never see your name, email, account or link. Only sales from the last {MAX_SALE_AGE_DAYS} days count toward a value. If {REPORTS_TO_HIDE} different established accounts (at least {MIN_ACCOUNT_AGE_DAYS} days old, with a sale or slab added) report a sale, it is hidden from values until we review it. We keep a log of those reviews and of reports, which we use only to run and protect the service.</p>

      <h2>Third parties</h2>
      <ul>
        <li><strong>Card and market data:</strong> card details and public market prices may be looked up from PSA and eBay using the card details only. We never log into your vault or marketplace accounts and never hold your cards.</li>
        <li><strong>eBay member data:</strong> SlabVault searches public eBay listings with an application token and does not store eBay member accounts or personal data. We honor eBay Marketplace Account Deletion notifications.</li>
        <li><strong>Service providers:</strong> hosting (Vercel), database and sign-in (Supabase), payments (Stripe) and email delivery (Resend). They process data only to provide their service to us.</li>
        <li><strong>Crash reports:</strong> we use Sentry to collect crash reports so we can fix bugs; these include technical details about the error but not your card collection or payment info. The app is configured not to send default personal information (<code>sendDefaultPii</code> is off), and we strip cookies, auth headers, query strings, and user fields other than a user id before a report is sent. Sentry does not store IP addresses: the project setting &ldquo;Prevent storing of IP addresses&rdquo; is on. Crash reports expire on Sentry&apos;s normal schedule.</li>
      </ul>

      {legacy && (
        <>
          <h2 id="legacy">Legacy Mode</h2>
          <p>Legacy Mode is an optional, website-only part of SlabVault where you record who gets which slab and leave a plain-English guide for your family. If you don&apos;t use it, we store nothing for it.</p>
          <ul>
            <li><strong>What we store:</strong> for each person you add, a first name, how they&apos;re related to you, and an email address only if you choose to add one; for each slab you plan, who it goes to, Keep or Sell, your personal note, which account email holds it, and where it is in your home safe; and your &ldquo;If you&apos;re my family, start here&rdquo; note and your preferred estate attorney or executor (name and phone or email), if you add them.</li>
            <li><strong>Other people&apos;s details:</strong> the people you list don&apos;t have SlabVault accounts and haven&apos;t signed up with us. Only add details you have a right to share, and keep it to what your family needs. We use their details only to show your own guide back to you. <strong>We never email or contact the people you list</strong>, never sell their details, and never use them for marketing.</li>
            <li><strong>Who can see it:</strong> only you, when signed in. It is protected by the same account security as the rest of your collection, and our database only lets your own account read these rows, and changes are saved only through SlabVault&apos;s own server after its checks. Nothing in Legacy Mode is shared with anyone today.</li>
            <li><strong>Private by default:</strong> the home-safe location is marked private unless you change it, and you can mark any note or whole slab private. Keep the home-safe location vague (for example &ldquo;second shelf, blue folder&rdquo;).</li>
            <li><strong>We never ask for passwords:</strong> Legacy Mode never asks for or stores passwords, PINs, safe combinations, two-factor or recovery codes, and it blocks saving text that looks like one. Tell your family where to find those instead.</li>
            <li><strong>Processors:</strong> the same providers as the rest of SlabVault store and serve this data: Supabase (database) and Vercel (hosting).</li>
            <li><strong>Keeping and deleting it:</strong> you can edit or remove any person, note or slab plan at any time. If a paid plan ends, nothing is deleted; your binder and guide stay readable. Deleting your account permanently deletes all of your Legacy Mode data.</li>
          </ul>
        </>
      )}

      <h2>Photos and AI analysis</h2>
      <p>When Grade Check is available, the photos you take are used only to estimate your card&apos;s condition (centering, corners, edges and surface). Photos are stored privately in your account, never made public unless you choose to share a result. We don&apos;t use your photos to train AI models. The analysis is done by an AI model through our hosting provider&apos;s AI gateway, which processes the image only to return the estimate. You can delete any check and its photos at any time, and deleting your account deletes all of them.</p>

      <h2>Affiliate links</h2>
      <p>Some deal links are paid links. They go through a SlabVault address (/go/…) that records the click as described above and then sends you to the marketplace. The marketplace (for example eBay through the eBay Partner Network) may set its own cookies once you arrive there, under its own privacy policy. We don&apos;t share your email or collection with marketplaces.</p>

      <h2>Cookies</h2>
      <ul>
        <li><strong>Sign-in cookies</strong> (set by Supabase): keep you signed in. Required for the app to work.</li>
        <li><strong>Checkout:</strong> Stripe sets its own cookies on its checkout and billing pages to process payments and prevent fraud.</li>
        <li><strong>Play app:</strong> if you open SlabVault from the Google Play Android app, a cookie remembers that so we can hide purchasing in the app. It is not used for advertising.</li>
        <li>We don&apos;t use advertising or cross-site tracking cookies.</li>
      </ul>

      <h2>What we don&apos;t do</h2>
      <ul>
        <li>We do not sell or rent your personal information.</li>
        <li>We do not show other users who added a sale. Sales you enter are shared as a price and a date only.</li>
        <li>We do not show ads or use your data to track you across other companies&apos; apps or websites.</li>
      </ul>

      <h2>Keeping and deleting your data</h2>
      <p>
        We keep your data while your account is active. You can delete any slab yourself at any time: sign in, open the slab, and choose <em>Remove</em>, or remove it from the inventory list. You can delete a note without removing the slab: open the slab and choose <em>Delete note</em>. Removing a slab also deletes its notes. To leave the Play tester waitlist or the Grade Check waitlist without deleting your account, email{" "}
        <a className="text-emerald-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
      <p>
        <strong>Delete your account yourself:</strong> sign in, open <Link className="text-emerald-400 underline" href="/settings">Settings</Link> and choose <em>Delete my account</em>. After you confirm, we immediately cancel any subscription and permanently delete your login, email, collection, notes, cost basis, values, watchlist, want list, the sold-price entries you added to the shared price pool (they are removed from the pool), portfolio history,{legacy ? " Legacy Mode data (heirs, notes, instructions)," : ""} extension tokens and any Play tester or Grade Check waitlist entries; deal clicks stay only as anonymous counts with your account id removed. This can&apos;t be undone. The IP address on your login session is deleted with the session. Vercel runtime logs that can include an IP are deleted after 1 hour on our current plan; Supabase API/edge logs that include an IP are deleted after 1 day, and auth audit logs after 24 hours. Crash reports expire on Sentry&apos;s normal schedule, and Stripe keeps its own payment records as tax and payment law require.
      </p>
      <p>
        You can also delete your account without the app. Instructions, including what we keep and for how long, are on the{" "}
        <Link className="text-emerald-400 underline" href="/delete-account">Delete your account</Link> page.
      </p>
      <p>If you can&apos;t sign in, email <a className="text-emerald-400 underline" href={`mailto:${CONTACT}?subject=${encodeURIComponent("Delete my account")}`}>{CONTACT}</a> from the address on your account with the subject <em>Delete my account</em> and we&apos;ll delete it within 30 days.</p>

      <h2>Age</h2>
      <p>SlabVault is for adults 18 and older. It is not directed at children, and we do not knowingly collect information from anyone under 13.</p>

      <h2>Changes and contact</h2>
      <p>If we make material changes to this policy we&apos;ll email account holders and update the date above. Privacy questions or requests: <a className="text-emerald-400 underline" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
    </LegalShell>
  );
}
