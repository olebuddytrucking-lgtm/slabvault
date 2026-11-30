"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Loader2, Save, Trash2 } from "lucide-react";
import { deleteMyAccount } from "@/app/actions/account";
import { createBillingPortalSession } from "@/app/actions/billing";
import { saveGradeSettings } from "@/app/actions/grade-check";
import { GcButton, GcCard } from "@/components/grade-check/ui";
import { toNum } from "@/components/grade-check/PriceFields";

const input = "min-h-12 w-full rounded-xl border border-gc-border bg-gc-bg px-3 text-[15px] text-gc-text focus:border-gc-gold focus:outline-none";

export function SettingsForms({ fee, shipping, hasBilling, demo }: { fee: number; shipping: number; hasBilling: boolean; demo: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(String(fee));
  const [s, setS] = useState(String(shipping));
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "portal" | "delete" | null>(null);
  const [confirm, setConfirm] = useState("");
  const [delMsg, setDelMsg] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <GcCard id="fees">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy("save");
            const r = await saveGradeSettings(toNum(f), toNum(s));
            setBusy(null);
            setSaved(r.ok ? "Saved. New checks will use these." : r.error);
          }}
        >
          <h2 className="text-lg font-semibold">Grading fee and shipping</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="set-fee" className="text-sm text-gc-muted">Grading fee ($)</label>
              <input id="set-fee" className={input} inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} />
            </div>
            <div>
              <label htmlFor="set-ship" className="text-sm text-gc-muted">Shipping & insurance ($)</label>
              <input id="set-ship" className={input} inputMode="decimal" value={s} onChange={(e) => setS(e.target.value)} />
            </div>
          </div>
          <GcButton type="submit" disabled={busy !== null}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}Save</GcButton>
          {saved && <p role="status" className="text-sm text-gc-green">{saved}</p>}
        </form>
      </GcCard>

      {hasBilling && (
        <GcCard className="space-y-3">
          <h2 className="text-lg font-semibold">Subscription</h2>
          <p className="text-sm text-gc-muted">Change plan, update your card or cancel in the Stripe billing portal.</p>
          <GcButton
            variant="secondary"
            disabled={busy !== null}
            onClick={async () => {
              setBusy("portal");
              const r = await createBillingPortalSession();
              setBusy(null);
              if (r.ok) window.location.href = r.data.url;
              else setSaved(r.error);
            }}
          >
            {busy === "portal" ? <Loader2 className="animate-spin" /> : <CreditCard />}Manage subscription
          </GcButton>
        </GcCard>
      )}

      <GcCard className="space-y-3 border-gc-red/40">
        <h2 className="text-lg font-semibold">Delete my account and data</h2>
        <p className="text-sm text-gc-muted">
          This cancels any subscription, deletes your Grade Check photos and results, your vault, watchlist and settings, then deletes your login. It can&apos;t be undone.
          {demo && " (Demo mode: only the demo Grade Check data is cleared.)"}
        </p>
        <label htmlFor="del-confirm" className="block text-sm">Type <strong>DELETE</strong> to confirm</label>
        <input id="del-confirm" className={input} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        <GcButton
          variant="danger"
          disabled={busy !== null || confirm.trim().toUpperCase() !== "DELETE"}
          onClick={async () => {
            setBusy("delete");
            const r = await deleteMyAccount(confirm);
            setBusy(null);
            if (r.ok) {
              router.push("/?deleted=1");
              router.refresh();
            } else setDelMsg(r.error);
          }}
        >
          {busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />}Delete my account and data
        </GcButton>
        {delMsg && <p role="alert" className="text-sm text-gc-red">{delMsg}</p>}
      </GcCard>
    </div>
  );
}
