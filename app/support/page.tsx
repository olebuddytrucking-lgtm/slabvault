import type { Metadata } from "next";
import { LegalShell } from "@/app/legal-shell";

export const metadata: Metadata = { title: "Support — SlabVault" };

const CONTACT = "yqpg594g+slabvault@mail.grokbot.com";

export default function SupportPage() {
  return (
    <LegalShell title="Support">
      <p>SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company.</p>
      <p>Need help with SlabVault? Email <a className="text-emerald-400 underline" href={`mailto:${CONTACT}?subject=SlabVault%20help`}>{CONTACT}</a> and we’ll get back to you within two business days.</p>
      <h2>Common questions</h2>
      <ul>
        <li><strong>A PSA cert won’t look up.</strong> Use the <em>Manual entry</em> tab in Add slabs. It works for PSA, BGS, SGC and CGC slabs.</li>
        <li><strong>A fee looks wrong.</strong> Tell us the platform and the fee you see. Every fee is shown line by line so you can check it.</li>
        <li><strong>Cancel or change a plan.</strong> Open Upgrade in the app to manage billing, or email us.</li>
        <li><strong>Delete my account.</strong> Go to Settings → Delete my account and data to delete it right away (including Grade Check photos), or email us from the address on your account and we’ll do it within 30 days.</li>
        <li><strong>Forgot password.</strong> Use “Forgot password?” on the sign-in page, or sign in with an email link instead.</li>
      </ul>
      <p>SlabVault never holds your cards and never asks for your PSA, eBay, Courtyard or Fanatics passwords.</p>
    </LegalShell>
  );
}
