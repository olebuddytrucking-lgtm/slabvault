import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { getSessionContext } from "@/lib/data";
import { LoginForm } from "@/components/dashboard/LoginForm";
import { isTwaServer } from "@/lib/twa";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; plan?: string; deleted?: string; store?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/");
  const ctx = await getSessionContext();
  const params = await searchParams;
  const { error, plan, deleted } = params;
  const twa = await isTwaServer({ store: params.store });
  const pickedPlan = !twa && (plan === "pro" || plan === "flipper") ? plan : null;
  if (ctx.authenticated) redirect(pickedPlan ? `/checkout?plan=${pickedPlan}` : "/");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      {deleted === "1" && (
        <p role="status" className="w-full max-w-sm rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">Your SlabVault account and its data have been deleted.</p>
      )}
      <LoginForm initialError={error ?? null} plan={pickedPlan} />
      <section aria-labelledby="data-heading" className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs leading-5 text-slate-400">
        <h2 id="data-heading" className="mb-1 font-semibold text-slate-200">How SlabVault handles your data</h2>
        <ul className="list-disc space-y-1 pl-4">
          <li>We store your sign-in email and the slabs you add (cert, card details, vault, cost, notes){twa ? "." : ", and your plan status."}</li>
          <li>We never ask for vault passwords, never log into PSA, eBay, Courtyard or Fanatics for you, and never hold your cards.</li>
          {!twa && <li>Payments are handled by Stripe. We never see or store your card number.</li>}
          <li>No ads, no selling data, no cross-app tracking. Delete slabs any time, or delete your whole account yourself in Settings.</li>
        </ul>
        <nav className="mt-3 flex gap-4 text-slate-300" aria-label="Legal">
          <a href="/privacy" className="underline-offset-2 hover:underline">Privacy Policy</a>
          <a href="/terms" className="underline-offset-2 hover:underline">Terms</a>
          <a href="/support" className="underline-offset-2 hover:underline">Support</a>
        </nav>
        <p className="mt-3 text-[11px] text-slate-500">For adults 18+. Values and fees are estimates, not financial advice.</p>
      </section>
    </main>
  );
}
