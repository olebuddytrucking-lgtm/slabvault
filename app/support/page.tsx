import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/app/legal-shell";
import { PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/constants";
import { isTwaServer } from "@/lib/twa";

export const metadata: Metadata = {
  title: "Support — SlabVault",
  description: "Get help with SlabVault: cert lookups, fees, billing and deleting your account.",
  alternates: { canonical: "/support" },
  openGraph: { type: "website", url: "/support", siteName: "SlabVault", images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "SlabVault" }], title: "Support — SlabVault", description: "Get help with SlabVault: cert lookups, fees, billing and deleting your account." },
};

const CONTACT = SUPPORT_EMAIL;

export default async function SupportPage() {
  const twa = await isTwaServer();
  return (
    <LegalShell title="Support">
      <p>Need help with SlabVault? Email <a className="text-emerald-400 underline" href={`mailto:${CONTACT}?subject=SlabVault%20help`}>{CONTACT}</a> and we’ll get back to you within two business days.</p>
      <h2>Common questions</h2>
      <ul>
        <li><strong>A PSA cert won’t look up.</strong> PSA cert lookup is coming soon (pending PSA’s API approval). For now use the <em>Manual entry</em> tab in Add slabs. It works for PSA, BGS, SGC and CGC slabs.</li>
        <li><strong>A fee looks wrong.</strong> Tell us the platform and the fee you see. Every fee is shown line by line so you can check it.</li>
        <li><strong>Cancel or change a plan.</strong> {twa ? "Email us and we’ll help. You keep access until the end of the period you paid for." : "Open Settings → Manage billing in the app, or email us. You keep access until the end of the period you paid for."}</li>
        <li><strong>Delete my account.</strong> Sign in and open Settings → Delete my account. It deletes your login and all your data right away. You can also follow the steps on the <Link className="text-emerald-400 underline" href="/delete-account">Delete your account</Link> page, or email <a className="text-emerald-400 underline" href={`mailto:${PRIVACY_EMAIL}?subject=${encodeURIComponent("Delete my account")}`}>{PRIVACY_EMAIL}</a> from the address on your account with the subject <em>Delete my account</em> and we’ll delete it within 30 days.</li>
        <li><strong>Forgot password.</strong> Use “Forgot password?” on the sign-in page, or sign in with an email link instead.</li>
      </ul>
      <p>SlabVault never holds your cards and never asks for your PSA, eBay, Courtyard or Fanatics passwords.</p>
      <p>Operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company.</p>
    </LegalShell>
  );
}
