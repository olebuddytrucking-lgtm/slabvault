// Pure helpers for the admin email that goes out when a shared sale is auto-hidden (no server-only import, so
// tests can run them against a fake store and a fake sender). It is a plain system notification: a few facts and a
// link to the admin review page.
import { REPORTS_TO_HIDE, UNREVIEWED_RESTORE_DAYS } from "@/config/pricing-pool";

export interface HideNotice {
  /** price_comp_review_log.id of the "hidden" row (the email is sent once per row). */
  logId: string;
  compId: string;
  hiddenAt: string;
  countedReports: number;
  sale: { cardKey: string; grader: string; grade: number; price: number; date: string } | null;
}

export interface HideNoticeStore {
  listUnnotifiedHides(limit: number): Promise<HideNotice[]>;
  /** error = null marks it sent; otherwise the problem is saved and the notice stays pending for the next run. */
  markHideNotified(logId: string, error: string | null): Promise<void>;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}

export type SendEmail = (msg: OutgoingEmail) => Promise<{ ok: true } | { ok: false; error: string }>;

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** ADMIN_NOTIFY_EMAIL when it looks like an address, otherwise the support address. */
export function resolveAdminNotifyAddress(adminNotifyEmail: string | null | undefined, supportEmail: string): string {
  const v = (adminNotifyEmail ?? "").trim();
  return EMAIL_RE.test(v) ? v : supportEmail;
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function renderHideNotice(n: HideNotice, adminUrl: string): { subject: string; text: string } {
  const sale = n.sale ? `${n.sale.cardKey} · ${n.sale.grader} ${n.sale.grade} · ${usd(n.sale.price)} on ${n.sale.date}` : "(the sale no longer exists)";
  return {
    subject: `SlabVault: a shared sale was hidden after ${REPORTS_TO_HIDE} reports`,
    text: [
      `A shared sale was hidden automatically after ${n.countedReports} reports from different trusted accounts.`,
      "",
      `Sale: ${sale}`,
      `Sale id: ${n.compId}`,
      `Hidden at: ${n.hiddenAt}`,
      "",
      `It is out of every card value until it is reviewed. If nobody reviews it within ${UNREVIEWED_RESTORE_DAYS} days it is restored automatically and the restore is logged.`,
      "",
      `Review it (admin sign-in required): ${adminUrl}`,
      "",
      "This is an automatic SlabVault system notification.",
    ].join("\n"),
  };
}

export interface NoticeRun {
  pending: number;
  sent: number;
  failed: number;
}

/** Sends one email per pending hide notice and marks it sent. A failed send leaves it pending (retried by the daily job). Never throws. */
export async function sendPendingHideNotices(store: HideNoticeStore, send: SendEmail, opts: { to: string; adminUrl: string; limit?: number }): Promise<NoticeRun> {
  const run: NoticeRun = { pending: 0, sent: 0, failed: 0 };
  let notices: HideNotice[] = [];
  try {
    notices = await store.listUnnotifiedHides(opts.limit ?? 20);
  } catch {
    return run;
  }
  run.pending = notices.length;
  for (const n of notices) {
    try {
      const { subject, text } = renderHideNotice(n, opts.adminUrl);
      const res = await send({ to: opts.to, subject, text, idempotencyKey: `price-comp-hidden-${n.logId}` });
      if (res.ok) {
        await store.markHideNotified(n.logId, null);
        run.sent++;
      } else {
        await store.markHideNotified(n.logId, res.error.slice(0, 300));
        run.failed++;
      }
    } catch (e) {
      run.failed++;
      try {
        await store.markHideNotified(n.logId, (e instanceof Error ? e.message : String(e)).slice(0, 300));
      } catch {
        /* keep going */
      }
    }
  }
  return run;
}
