import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/app/legal-shell";
import { PRIVACY_EMAIL } from "@/lib/constants";
import { isLegacyModeEnabled } from "@/lib/env";

export const metadata: Metadata = {
  title: "Delete your account — SlabVault",
  description: "How to request deletion of your SlabVault account and data without the app, what we delete, and what we keep.",
  alternates: { canonical: "/delete-account" },
  openGraph: {
    type: "website",
    url: "/delete-account",
    siteName: "SlabVault",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "SlabVault" }],
    title: "Delete your account — SlabVault",
    description: "How to request deletion of your SlabVault account and data without the app, what we delete, and what we keep.",
  },
};

const DELETE_MAIL = `mailto:${PRIVACY_EMAIL}?subject=${encodeURIComponent("Delete my account")}`;

export default function DeleteAccountPage() {
  // Legacy Mode lines appear only where the Legacy switch is on (Preview today), like the privacy policy.
  const legacy = isLegacyModeEnabled();
  return (
    <LegalShell title="Delete your account" updated="December 1, 2026">
      <p>
        You can delete your SlabVault account and its data without using the Android app. Use either option below.
        We complete email requests within 30 days. Deleting an account yourself is immediate and can&apos;t be undone.
      </p>

      <h2>Delete individual items without deleting your account</h2>
      <p>You can remove parts of your data and still keep your login.</p>
      <ul>
        <li>
          <strong>Slabs:</strong> sign in, open your collection, open the slab, and choose <em>Remove</em>.
          You can also remove a slab from the inventory list. This can&apos;t be undone, and it also deletes any notes on that slab{legacy ? " and that slab's Legacy Mode plan" : ""}.
        </li>
        {legacy && (
          <li>
            <strong>Legacy Mode:</strong> sign in, open <em>Legacy</em>, and edit or remove any person, note or slab plan, or clear your &ldquo;start here&rdquo; instructions.
          </li>
        )}
        <li>
          <strong>Notes:</strong> sign in, open the slab, and choose <em>Delete note</em>.
          This removes the note and keeps the slab. Removing a slab also deletes its notes.
        </li>
        <li>
          <strong>Waitlist emails:</strong> to leave the Play tester waitlist (from the{" "}
          <Link className="text-emerald-400 underline" href="/get">Get the app</Link> page) or the Grade Check waitlist, email{" "}
          <a className="text-emerald-400 underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>{" "}
          from the address you signed up with. You do not have to delete your account.
        </li>
      </ul>

      <h2>How to request deletion</h2>
      <ul>
        <li>
          <strong>In the app or on the website:</strong> sign in, open{" "}
          <Link className="text-emerald-400 underline" href="/settings">Settings</Link>, then choose <em>Delete my account</em> and confirm.
        </li>
        <li>
          <strong>By email:</strong> write to{" "}
          <a className="text-emerald-400 underline" href={DELETE_MAIL}>{PRIVACY_EMAIL}</a> from the email address on the account.
          Use the subject <em>Delete my account</em>. If you can&apos;t use that inbox, tell us why and include enough detail for us to find the account.
        </li>
      </ul>

      <h2>What we delete</h2>
      <p>When we delete an account, we remove:</p>
      <ul>
        <li>The login and the email address on the account</li>
        <li>Your collection: cert numbers, card details, notes, cost basis and values</li>
        <li>Your watchlist, want list and portfolio history</li>
        <li>Sold-price entries you added to the shared price pool (they are removed from the pool)</li>
        {legacy && <li>Legacy Mode data (heirs, notes, instructions)</li>}
        <li>Play tester waitlist and Grade Check waitlist entries for that email</li>
        <li>Extension tokens and any Grade Check photos once that feature is live</li>
      </ul>
      <p>If you have a paid plan, we also cancel it so you are not billed again.</p>

      <h2>What we keep, and for how long</h2>
      <ul>
        <li><strong>Vercel runtime and request logs</strong> (which can include an IP address): 1 hour on our current Hobby plan, then deleted. We have no log drains that would keep them longer.</li>
        <li><strong>Supabase API/edge logs</strong> (which include the client IP): 1 day on our current Free plan. Auth audit logs: 24 hours. The IP address stored on your login session is deleted when the session ends or the account is deleted.</li>
        <li><strong>Crash reports</strong> in Sentry: kept on Sentry&apos;s normal retention schedule, without your collection or payment details. The app does not send default personal information. Sentry does not store IP addresses: the &ldquo;Prevent storing of IP addresses&rdquo; setting is on.</li>
        <li><strong>Anonymized deal-click counts:</strong> the click stays as a count, with your account id removed.</li>
        <li><strong>Stripe payment records:</strong> Stripe keeps its own records as tax and payment law require. We never store your full card number.</li>
      </ul>

      <h2>Timeline</h2>
      <p>
        Self-serve deletion in Settings happens right away. Email requests sent to {PRIVACY_EMAIL} from the account email
        are completed within 30 days. More detail is in our{" "}
        <Link className="text-emerald-400 underline" href="/privacy">Privacy Policy</Link>.
      </p>
    </LegalShell>
  );
}
