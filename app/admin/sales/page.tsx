import { requireAdminPage } from "@/lib/admin";
import { getSystemPricingStore, type FlaggedSaleRow } from "@/lib/pricing/store";
import { REPORTS_TO_HIDE, UNREVIEWED_RESTORE_DAYS } from "@/config/pricing-pool";
import { formatUsd } from "@/lib/utils";
import { ReviewButtons } from "@/app/admin/sales/ReviewButtons";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix" });
const daysLeft = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000)) : null);

function SalesTable({ rows }: { rows: FlaggedSaleRow[] }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-800">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="bg-slate-900 text-left text-[11px] uppercase tracking-wider text-slate-400">
          <tr><th className="p-3">Flagged</th><th className="p-3">Card · grade</th><th className="p-3">Sale</th><th className="p-3">Added by</th><th className="p-3">Reports</th><th className="p-3">Status</th><th className="p-3">Decision</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {rows.map((r) => {
            const left = daysLeft(r.autoRestoreAt);
            const [label, tone] = r.hidden === "review" ? ["Hidden, waiting for review", "text-amber-300"] : r.hidden === "removed" ? ["Removed by admin", "text-rose-300"] : r.review === "restored" ? [r.reviewSource === "auto" ? `Restored automatically (no review in ${UNREVIEWED_RESTORE_DAYS} days)` : "Restored by admin", "text-emerald-300"] : ["Visible", "text-slate-300"];
            return (
              <tr key={r.compId}>
                <td className="p-3 whitespace-nowrap">{fmt(r.lastFlaggedAt)}</td>
                <td className="p-3">{r.comp ? `${r.comp.cardKey} · ${r.comp.grader} ${r.comp.grade}` : "Sale deleted"}</td>
                <td className="p-3 tabular">{r.comp ? `${formatUsd(r.comp.price)} on ${r.comp.date}` : "—"}</td>
                <td className="p-3">{r.comp?.addedByEmail ?? "—"}</td>
                <td className="p-3">
                  {r.countedReports} of {REPORTS_TO_HIDE} counted{r.totalReports > r.countedReports ? ` · ${r.totalReports - r.countedReports} not counted` : ""}{r.autoFlagged ? " · out of range" : ""}
                  {r.reports.map((x, i) => (
                    <div key={i} className="text-[11px] text-slate-500">
                      {x.by} · {x.counted ? "counted" : "not counted (new account or nothing added yet)"}{x.note ? ` · “${x.note}”` : ""}
                    </div>
                  ))}
                  <div className="text-[11px] text-slate-600">sale id {r.compId}</div>
                </td>
                <td className={`p-3 ${tone}`}>
                  {label}
                  {r.hidden === "review" && r.hiddenAt && (
                    <div className="text-[11px] text-slate-500">Hidden {fmt(r.hiddenAt)} · restores itself in {left} day{left === 1 ? "" : "s"} if nobody decides</div>
                  )}
                </td>
                <td className="p-3">{r.comp ? <ReviewButtons compId={r.compId} review={r.review} /> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Flagged shared sales for admins. The admin check runs on the server before anything is loaded (non-admins get a 404). */
export default async function AdminSales() {
  await requireAdminPage("/admin/sales");
  const store = getSystemPricingStore();
  const [{ available, rows }, log] = await Promise.all([store.listFlaggedSales(200), store.listReviewLog(30)]);
  const waiting = rows.filter((r) => r.hidden === "review");
  const rest = rows.filter((r) => r.hidden !== "review");
  return (
    <>
      <h1 className="text-2xl font-semibold text-white">Flagged sales</h1>
      <p className="mt-1 text-sm text-slate-400">
        A sale is hidden from every value when {REPORTS_TO_HIDE} different trusted accounts report it (account at least 14 days old that has added a sale or slab). Reports from other accounts are listed here but never hide anything. Restore puts a sale back (more reports won&apos;t hide it again). Remove keeps it hidden for good. If nobody decides within {UNREVIEWED_RESTORE_DAYS} days, it is restored automatically and logged below. Nothing is deleted.
      </p>
      {!available ? (
        <p className="mt-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">Not switched on: migration 014 (price_comp_flags, price_comp_review, price_comp_review_log) hasn&apos;t been applied.</p>
      ) : (
        <>
          <h2 className="mt-8 text-lg font-semibold text-white">Hidden, waiting for review ({waiting.length})</h2>
          {waiting.length === 0 ? <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">Nothing is waiting for review.</p> : <SalesTable rows={waiting} />}
          <h2 className="mt-8 text-lg font-semibold text-white">Other flagged sales ({rest.length})</h2>
          {rest.length === 0 ? <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">Nothing else flagged.</p> : <SalesTable rows={rest} />}
          <h2 className="mt-8 text-lg font-semibold text-white">Audit log (latest {log.rows.length})</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[700px] text-sm">
              <thead className="bg-slate-900 text-left text-[11px] uppercase tracking-wider text-slate-400">
                <tr><th className="p-3">When</th><th className="p-3">Action</th><th className="p-3">By</th><th className="p-3">Reason</th><th className="p-3">Sale id</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {log.rows.length === 0 && <tr><td className="p-3 text-slate-400" colSpan={5}>No entries yet.</td></tr>}
                {log.rows.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 whitespace-nowrap">{fmt(l.createdAt)}</td>
                    <td className="p-3">{l.action.replace("_", " ")}</td>
                    <td className="p-3">{l.actor}</td>
                    <td className="p-3">{l.reason}{l.action === "hidden" ? (l.notifiedAt ? " · admin emailed" : l.notifyError ? ` · email problem: ${l.notifyError}` : " · email pending") : ""}</td>
                    <td className="p-3 text-[11px] text-slate-500">{l.compId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
