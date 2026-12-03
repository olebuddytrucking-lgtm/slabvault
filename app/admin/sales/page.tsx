import { requireAdminPage } from "@/lib/admin";
import { getSystemPricingStore } from "@/lib/pricing/store";
import { formatUsd } from "@/lib/utils";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix" });

/** Read-only review list for reported and auto-flagged shared sales. Remove a bad sale in Supabase (price_comps); its flags go with it. */
export default async function AdminSales() {
  await requireAdminPage("/admin/sales");
  const { available, rows } = await getSystemPricingStore().listFlags(200);
  return (
    <>
      <h1 className="text-2xl font-semibold text-white">Flagged sales</h1>
      <p className="mt-1 text-sm text-slate-400">Sales other collectors reported, and sales auto-flagged for being over 2x or under 0.5x the other collectors&apos; median. Newest first. Read-only.</p>
      {!available ? (
        <p className="mt-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">Not switched on: migration 012 (price_comp_flags) hasn&apos;t been applied.</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">Nothing flagged.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-slate-900 text-left text-[11px] uppercase tracking-wider text-slate-400">
              <tr><th className="p-3">When</th><th className="p-3">Why</th><th className="p-3">Card · grade</th><th className="p-3">Sale</th><th className="p-3">Added by</th><th className="p-3">Reported by / note</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 whitespace-nowrap">{fmt(r.createdAt)}</td>
                  <td className="p-3">{r.reason === "user_report" ? "Reported" : "Out of normal range"}</td>
                  <td className="p-3">{r.comp ? `${r.comp.cardKey} · ${r.comp.grader} ${r.comp.grade}` : "Sale deleted"}</td>
                  <td className="p-3 tabular">{r.comp ? `${formatUsd(r.comp.price)} on ${r.comp.date}` : "—"}</td>
                  <td className="p-3">{r.comp?.addedByEmail ?? "—"}</td>
                  <td className="p-3">{r.reporterEmail ?? (r.reason === "user_report" ? "—" : "Automatic")}{r.note ? ` · ${r.note}` : ""}<div className="text-[11px] text-slate-500">sale id {r.compId}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
