import { requireAdminPage } from "@/lib/admin";
import { getSystemPricingStore } from "@/lib/pricing/store";
import { REPORTS_TO_HIDE } from "@/config/pricing-pool";
import { formatUsd } from "@/lib/utils";
import { ReviewButtons } from "@/app/admin/sales/ReviewButtons";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix" });

const STATUS = {
  review: ["Hidden, waiting for review", "text-amber-300"],
  removed: ["Removed", "text-rose-300"],
} as const;

/** Flagged shared sales, one row per sale. Admins restore a hidden sale or remove it; nothing is deleted. */
export default async function AdminSales() {
  await requireAdminPage("/admin/sales");
  const { available, rows } = await getSystemPricingStore().listFlaggedSales(200);
  return (
    <>
      <h1 className="text-2xl font-semibold text-white">Flagged sales</h1>
      <p className="mt-1 text-sm text-slate-400">
        A sale reported by {REPORTS_TO_HIDE} different users is hidden from every value until you restore or remove it. Restore puts it back (more reports won&apos;t hide it again). Remove keeps it hidden for good. The sale and its reports stay on record. Sales auto-flagged for being over 2x or under 0.5x the other collectors&apos; median are listed too, but only user reports hide a sale.
      </p>
      {!available ? (
        <p className="mt-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">Not switched on: migration 014 (price_comp_flags, price_comp_review) hasn&apos;t been applied.</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">Nothing flagged.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-slate-900 text-left text-[11px] uppercase tracking-wider text-slate-400">
              <tr><th className="p-3">Last flagged</th><th className="p-3">Card · grade</th><th className="p-3">Sale</th><th className="p-3">Added by</th><th className="p-3">Reports</th><th className="p-3">Status</th><th className="p-3">Decision</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map((r) => {
                const [label, tone] = r.hidden ? STATUS[r.hidden] : r.review === "restored" ? ["Restored by admin", "text-emerald-300"] : ["Visible", "text-slate-300"];
                return (
                  <tr key={r.compId}>
                    <td className="p-3 whitespace-nowrap">{fmt(r.lastFlaggedAt)}</td>
                    <td className="p-3">{r.comp ? `${r.comp.cardKey} · ${r.comp.grader} ${r.comp.grade}` : "Sale deleted"}</td>
                    <td className="p-3 tabular">{r.comp ? `${formatUsd(r.comp.price)} on ${r.comp.date}` : "—"}</td>
                    <td className="p-3">{r.comp?.addedByEmail ?? "—"}</td>
                    <td className="p-3">
                      {r.userReports} of {REPORTS_TO_HIDE}{r.autoFlagged ? " · out of range" : ""}
                      {r.reporterEmails.length > 0 && <div className="text-[11px] text-slate-500">{r.reporterEmails.join(", ")}</div>}
                      {r.notes.map((n, i) => <div key={i} className="text-[11px] text-slate-500">“{n}”</div>)}
                      <div className="text-[11px] text-slate-600">sale id {r.compId}</div>
                    </td>
                    <td className={`p-3 ${tone}`}>{label}</td>
                    <td className="p-3">{r.comp ? <ReviewButtons compId={r.compId} review={r.review} /> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
