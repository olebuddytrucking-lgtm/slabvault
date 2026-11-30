import { requireAdminPage } from "@/lib/admin";
import { FOUNDING_MEMBER_SEATS } from "@/lib/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { listPaidSubscriptions } from "@/lib/founding";

export const dynamic = "force-dynamic";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Phoenix" });

/** Read-only. Nothing on this page writes to Stripe (no "tag as founding" action). */
export default async function AdminHome() {
  await requireAdminPage("/admin");
  const [subs, dbPaid] = await Promise.all([
    listPaidSubscriptions(),
    createSupabaseAdminClient()
      .from("profiles")
      .select("email, tier, created_at")
      .in("tier", ["pro", "flipper"])
      .order("created_at")
      .then(({ data }) => data ?? []),
  ]);
  const founding = subs?.filter((s) => s.founding).length ?? 0;

  return (
    <>
      <h1 className="text-2xl font-semibold text-white">Paid subscribers</h1>
      <p className="mt-1 text-sm text-slate-400">Live from Stripe (read-only). Founding seats used: {subs ? `${founding} of ${FOUNDING_MEMBER_SEATS}` : "unknown"}.</p>

      {subs == null ? (
        <p className="mt-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">Couldn&apos;t read Stripe (key missing or request failed).</p>
      ) : subs.length === 0 ? (
        <p className="mt-6 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">No active, trialing or past-due subscriptions.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-slate-900 text-left text-[11px] uppercase tracking-wider text-slate-400">
              <tr><th className="p-3">Customer email</th><th className="p-3">Plan</th><th className="p-3">Started</th><th className="p-3">Status</th><th className="p-3">Founding</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {subs.map((s) => (
                <tr key={s.id}>
                  <td className="p-3">{s.customerEmail ?? "—"}</td>
                  <td className="p-3">{s.plan === "pro" ? "Collector Pro" : s.plan === "flipper" ? "Flipper" : "Other price"}</td>
                  <td className="p-3">{fmt(s.startedAt)}</td>
                  <td className="p-3">{s.status}{s.cancelAtPeriodEnd ? " (cancels at period end)" : ""}</td>
                  <td className="p-3">{s.founding ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mt-10 text-lg font-semibold text-white">Database: profiles on a paid tier</h2>
      {dbPaid.length === 0 ? (
        <p className="mt-2 text-sm text-slate-400">None.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm text-slate-300">
          {dbPaid.map((p) => (
            <li key={`${p.email}-${p.created_at}`}>{p.email ?? "—"} · {p.tier === "pro" ? "Collector Pro" : "Flipper"} · since {fmt(p.created_at as string)}</li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-xs text-slate-500">Founding flag = Stripe subscription metadata founding_member=&quot;true&quot;, set at checkout while seats are left. A spot reopens when that subscription is canceled.</p>
    </>
  );
}
