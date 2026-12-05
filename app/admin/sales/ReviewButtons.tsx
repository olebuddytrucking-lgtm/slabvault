"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reviewFlaggedSale } from "@/app/actions/admin-sales";

/** Restore (put back into values) or Remove (hidden for good) a flagged sale. Admin only: the action checks. */
export function ReviewButtons({ compId, review }: { compId: string; review: "restored" | "removed" | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (decision: "restored" | "removed") =>
    start(async () => {
      const res = await reviewFlaggedSale({ compId, decision });
      if (!res.ok) setError(res.error);
      else { setError(null); router.refresh(); }
    });
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex gap-2">
        <button disabled={pending || review === "restored"} onClick={() => go("restored")} className="rounded-md border border-emerald-500/50 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-40">Restore</button>
        <button disabled={pending || review === "removed"} onClick={() => go("removed")} className="rounded-md border border-rose-500/50 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/10 disabled:opacity-40">Remove</button>
      </div>
      {error && <span className="text-[11px] text-rose-300">{error}</span>}
    </div>
  );
}
