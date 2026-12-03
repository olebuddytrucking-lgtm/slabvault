import { siteUrl } from "@/lib/site";
import "server-only";
import { Resend } from "resend";
import { QUOTE_SOURCE_LABELS } from "@/lib/constants";
import { env } from "@/lib/env";
import { getSystemStore } from "@/lib/data";
import type { TriggeredAlert } from "@/lib/services/quote-sync";
import { canonicalTitle, formatPct, formatUsd } from "@/lib/utils";

/**
 * Watchlist alert emails via Resend.
 * - One email per user per run (all of that user's triggered alerts together).
 * - Numbers come from the real fee-adjusted arbitrage evaluation, never estimates.
 * - Without RESEND_API_KEY / ALERT_FROM_EMAIL it logs and skips (demo mode keeps working).
 * - Re-sends are suppressed by the watchlist cooldown (last_triggered_at) and a
 *   Resend idempotency key, so a retried cron run can't email twice.
 */

let client: Resend | null = null;
function resend(): Resend | null {
  const key = env().RESEND_API_KEY;
  if (!key) return null;
  return (client ??= new Resend(key));
}

export const isEmailConfigured = () => Boolean(env().RESEND_API_KEY && env().ALERT_FROM_EMAIL);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string | null | undefined) => (u && /^https:\/\//.test(u) ? u : null);

function appUrl() {
  return siteUrl();
}

interface AlertLine {
  title: string;
  reason: string;
  ask: string;
  exitLine: string | null;
  spreadLine: string | null;
  listingUrl: string | null;
}

function toLine(t: TriggeredAlert): AlertLine {
  const o = t.opportunity;
  return {
    title: canonicalTitle(t.spec),
    reason: t.reason,
    ask: t.lowestAsk != null ? formatUsd(t.lowestAsk) : "n/a",
    exitLine: o ? `${formatUsd(o.bestExit.netExit)} net via ${QUOTE_SOURCE_LABELS[o.bestExit.source]}` : null,
    spreadLine: o ? `+${formatUsd(o.netSpread)} (${formatPct(o.roiPct)} ROI · ${o.confidence.toUpperCase()} confidence)` : null,
    listingUrl: safeUrl(t.listingUrl),
  };
}

export function renderAlertEmail(lines: AlertLine[]) {
  const n = lines.length;
  const first = lines[0]!;
  const subject =
    n === 1
      ? `SlabVault price alert: ${first.title}${first.spreadLine ? ` · ${first.spreadLine.split(" (")[0]} spread` : ` · ask ${first.ask}`}`
      : `SlabVault: ${n} price alerts triggered`;
  const manageUrl = `${appUrl()}/`;

  lines = lines.map((l) => ({ ...l, listingUrl: safeUrl(l.listingUrl) }));
  const cards = lines
    .map(
      (l) => `
      <tr><td style="padding:0 0 12px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1e293b;border:1px solid #334155;border-radius:10px">
          <tr><td style="padding:16px">
            <div style="font-size:15px;font-weight:700;color:#f8fafc;margin:0 0 6px 0">${esc(l.title)}</div>
            <div style="font-size:12px;color:#fbbf24;margin:0 0 10px 0">Triggered: ${esc(l.reason)}</div>
            <div style="font-size:13px;color:#cbd5e1;line-height:1.6">
              Lowest Buy-It-Now (with shipping): <strong style="color:#f8fafc">${esc(l.ask)}</strong><br/>
              ${l.exitLine ? `Best exit after fees: <strong style="color:#f8fafc">${esc(l.exitLine)}</strong><br/>` : ""}
              ${l.spreadLine ? `Net spread: <strong style="color:#34d399">${esc(l.spreadLine)}</strong>` : ""}
            </div>
            ${l.listingUrl ? `<div style="margin-top:12px"><a href="${esc(l.listingUrl)}" style="display:inline-block;background:#10b981;color:#022c22;padding:9px 16px;border-radius:8px;text-decoration:none;font-weight:700;font-size:13px">View listing →</a></div>` : ""}
          </td></tr>
        </table>
      </td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html><body style="margin:0;background:#020617;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#020617;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
        <tr><td style="padding:0 0 16px 0;font-size:18px;font-weight:700;color:#10b981;line-height:32px"><img src="${esc(siteUrl())}/icon-192.png" width="32" height="32" alt="" style="width:32px;height:32px;vertical-align:middle;margin-right:8px;border:0"/> <span style="vertical-align:middle">SlabVault</span></td></tr>
        <tr><td style="padding:0 0 16px 0;font-size:14px;color:#94a3b8">${n === 1 ? "A card on your want list hit your price alert." : `${n} cards on your want list hit your price alerts.`} Prices move fast, so check the listing before you buy.</td></tr>
        ${cards}
        <tr><td style="padding:8px 0 0 0;font-size:11px;color:#64748b;line-height:1.6">
          You're getting this because you set these price alerts in SlabVault. <a href="${esc(manageUrl)}" style="color:#38bdf8">Manage or remove price alerts</a>.<br/>
          Fee-adjusted estimates from listing and comp data. Informational only, not financial advice.
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;

  const text = [
    n === 1 ? "A card on your want list hit your price alert." : `${n} cards on your want list hit your price alerts.`,
    "",
    ...lines.flatMap((l) => [
      l.title,
      `  Triggered: ${l.reason}`,
      `  Lowest Buy-It-Now (with shipping): ${l.ask}`,
      ...(l.exitLine ? [`  Best exit after fees: ${l.exitLine}`] : []),
      ...(l.spreadLine ? [`  Net spread: ${l.spreadLine}`] : []),
      ...(l.listingUrl ? [`  Listing: ${l.listingUrl}`] : []),
      "",
    ]),
    `Manage price alerts: ${manageUrl}`,
    "Fee-adjusted estimates. Informational only, not financial advice.",
  ].join("\n");

  return { subject: subject.slice(0, 180), html, text };
}

export interface NotifyResult {
  sent: number;
  skipped: number;
  failed: number;
}

/** Groups triggered alerts by user and sends one email each. Never throws. */
export async function notifyTriggeredAlerts(triggered: TriggeredAlert[], runKey: string): Promise<NotifyResult> {
  const result: NotifyResult = { sent: 0, skipped: 0, failed: 0 };
  if (!triggered.length) return result;

  const byUser = new Map<string, TriggeredAlert[]>();
  for (const t of triggered) byUser.set(t.watch.user_id, [...(byUser.get(t.watch.user_id) ?? []), t]);

  const client = resend();
  const from = env().ALERT_FROM_EMAIL;
  if (!client || !from) {
    result.skipped = byUser.size;
    console.log(JSON.stringify({ event: "email.alerts_skipped", reason: "RESEND_API_KEY or ALERT_FROM_EMAIL not set", users: byUser.size, alerts: triggered.length }));
    return result;
  }

  // Alerts can belong to users other than the one who triggered the refresh,
  // so look emails up with the system store (service role), never a user session.
  const store = getSystemStore();
  for (const [userId, alerts] of byUser) {
    try {
      const profile = await store.getProfile(userId);
      const to = profile.email;
      if (!to || to.endsWith(".local")) {
        result.skipped++;
        continue;
      }
      const { subject, html, text } = renderAlertEmail(alerts.map(toLine));
      const { error } = await client.emails.send(
        { from, to, subject, html, text, replyTo: env().ALERT_REPLY_TO, tags: [{ name: "type", value: "watchlist_alert" }] },
        { idempotencyKey: `watch-${userId}-${runKey}`.slice(0, 256) },
      );
      if (error) {
        result.failed++;
        console.error(JSON.stringify({ event: "email.alert_failed", userId, error: error.message }));
      } else {
        result.sent++;
      }
    } catch (err) {
      result.failed++;
      console.error(JSON.stringify({ event: "email.alert_failed", userId, error: err instanceof Error ? err.message : String(err) }));
    }
  }
  return result;
}
