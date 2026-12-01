"use client";
import { useState } from "react";
import { CreditCard, Loader2, Trash2 } from "lucide-react";
import { createBillingPortalSession } from "@/app/actions/billing";
import { Button } from "@/components/ui/button";
import { useTwa } from "@/components/twa-provider";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";

export function SettingsPanel({ hasBilling, demo, paid }: { hasBilling: boolean; demo: boolean; paid: boolean }) {
  const twa = useTwa();
  const [busy, setBusy] = useState<"portal" | "delete" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [delError, setDelError] = useState<string | null>(null);
  const ready = confirm.trim().toUpperCase() === "DELETE";

  async function openPortal() {
    setBusy("portal");
    const r = await createBillingPortalSession();
    if (r.ok) {
      window.location.href = r.data.url;
      return;
    }
    setBusy(null);
    setMsg(r.error);
  }

  async function deleteAccount() {
    if (!ready) return;
    setBusy("delete");
    setDelError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't delete the account.");
      window.location.href = "/login?deleted=1";
    } catch (err) {
      setBusy(null);
      setDelError(err instanceof Error ? err.message : "Couldn't delete the account.");
    }
  }

  return (
    <div className="mt-8 space-y-5">
      {hasBilling && !twa && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-lg font-semibold text-white">Subscription</h2>
          <p className="text-sm text-slate-400">Change plan, update your card, or cancel in the secure Stripe billing portal. If you cancel, you keep access until the end of the period you paid for.</p>
          <Button variant="secondary" className="h-12" disabled={busy !== null} onClick={openPortal}>
            {busy === "portal" ? <Loader2 className="animate-spin" /> : <CreditCard />}Manage billing
          </Button>
          {msg && <p role="alert" className="text-sm text-rose-300">{msg}</p>}
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-rose-500/40 bg-rose-500/[0.04] p-5">
        <h2 className="text-lg font-semibold text-white">Delete my account</h2>
        <p className="text-sm leading-6 text-slate-300">
          Permanently deletes your SlabVault login and everything tied to it: every slab, your values and notes, watchlist alerts, portfolio history, and browser-extension tokens.
          {paid && !twa && " Your subscription is cancelled right away so you aren't billed again (no refund for the rest of the current period, except where required by law)."}{" "}
          This can&apos;t be undone.{!twa && " Stripe keeps its own record of past payments, as payment and tax law require."}
        </p>
        {demo ? (
          <p className="text-sm text-slate-500">Not available in demo mode.</p>
        ) : (
          <Button variant="destructive" className="h-12" disabled={busy !== null} onClick={() => { setConfirm(""); setDelError(null); setOpen(true); }}>
            <Trash2 />Delete my account
          </Button>
        )}
      </section>

      <Dialog open={open} onClose={() => busy !== "delete" && setOpen(false)} title="Delete your account?" description="This permanently deletes your login and all your SlabVault data. It can't be undone.">
        <div className="space-y-4">
          <div>
            <Label htmlFor="del-confirm">Type DELETE to confirm</Label>
            <Input id="del-confirm" className="h-12 text-base sm:text-sm" autoComplete="off" autoCapitalize="characters" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          {delError && <p role="alert" className="text-sm text-rose-300">{delError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className="h-12" disabled={busy === "delete"} onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="destructive" className="h-12" disabled={!ready || busy === "delete"} onClick={deleteAccount}>
              {busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />}Permanently delete
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
