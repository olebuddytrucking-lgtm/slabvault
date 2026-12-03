// Pure: the daily want-list digest email (max 1 per user per day). Not sent until
// WANT_ALERT_EMAILS=true, UNSUBSCRIBE_SECRET and ALERT_MAILING_ADDRESS are all set.
import { PAID_LINK_DISCLOSURE } from "@/lib/pricing/disclosure";

export interface DigestAlert {
  id: string;
  title: string;
  price: number;
  why: string;
}

export interface DigestInput {
  alerts: DigestAlert[];
  siteUrl: string;
  unsubscribeUrl: string;
  mailingAddress: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const usd = (n: number) => `$${n.toFixed(2)}`;

export function digestIdempotencyKey(userId: string, utcDate: string) {
  return `digest-${userId}-${utcDate}`;
}

export function renderWantDigest(input: DigestInput) {
  const n = input.alerts.length;
  const subject = n === 1 ? `Want list: ${input.alerts[0]!.title} at ${usd(input.alerts[0]!.price)}` : `Want list: ${n} listings matched today`;
  const link = (id: string) => `${input.siteUrl}/go/${encodeURIComponent(id)}?s=email`;
  const rows = input.alerts
    .map(
      (a) =>
        `<li style="margin:0 0 12px"><a href="${esc(link(a.id))}" rel="sponsored nofollow noopener">${esc(a.title)}</a> — <strong>${esc(usd(a.price))}</strong><br><span style="color:#64748b;font-size:12px">Why this matched: ${esc(a.why)}</span></li>`,
    )
    .join("");
  const html = `<div style="font-family:Arial,sans-serif;color:#0f172a">
<p>Listings that matched your SlabVault want list today:</p>
<p style="color:#64748b;font-size:12px">${esc(PAID_LINK_DISCLOSURE)}</p>
<ul style="padding-left:18px">${rows}</ul>
<hr style="border:none;border-top:1px solid #e2e8f0">
<p style="color:#64748b;font-size:12px">You get at most one of these emails a day. <a href="${esc(input.unsubscribeUrl)}">Unsubscribe from want-list alert emails</a>.</p>
<p style="color:#64748b;font-size:12px">SlabVault · Trever Guilbeau Consulting LLC · ${esc(input.mailingAddress)}</p>
</div>`;
  const text = [
    "Listings that matched your SlabVault want list today:",
    PAID_LINK_DISCLOSURE,
    "",
    ...input.alerts.map((a) => `- ${a.title} — ${usd(a.price)}\n  ${link(a.id)}\n  Why this matched: ${a.why}`),
    "",
    `Unsubscribe: ${input.unsubscribeUrl}`,
    `SlabVault · Trever Guilbeau Consulting LLC · ${input.mailingAddress}`,
  ].join("\n");
  const headers = {
    "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
  return { subject, html, text, headers };
}
