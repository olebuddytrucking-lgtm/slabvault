import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { buildDashboardData } from "@/lib/services/portfolio";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect("/login");

  try {
    const data = await buildDashboardData(ctx.store, ctx.userId, ctx.email);
    return <DashboardShell data={data} />;
  } catch (err) {
    return (
      <main className="mx-auto max-w-xl p-8">
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6">
          <h1 className="text-lg font-semibold text-rose-300">Couldn&apos;t load your portfolio</h1>
          <p className="mt-2 text-sm text-slate-300">{errorMessage(err)}</p>
          <p className="mt-4 text-xs text-slate-400">
            If you just connected Supabase, make sure you ran <code>supabase/migrations/001_initial_schema.sql</code> and set
            <code> SUPABASE_SERVICE_ROLE_KEY</code>.
          </p>
        </div>
      </main>
    );
  }
}
