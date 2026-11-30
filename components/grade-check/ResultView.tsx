"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, RotateCcw, Share2 } from "lucide-react";
import { setToGrade, shareCheck } from "@/app/actions/grade-check";
import { FinePrint, GradeBars, MoneyMath, VerdictCard, WhatWeChecked } from "@/components/grade-check/ResultParts";
import { GcButton, GcLink } from "@/components/grade-check/ui";
import type { GradeCheck } from "@/types/database";

/** Full result screen for the owner (or a demo run that isn't stored). */
export function ResultView({ check, imageUrl, demo = false, onCheckAnother }: { check: GradeCheck; imageUrl: string | null; demo?: boolean; onCheckAnother?: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState(check.status);
  const [busy, setBusy] = useState<"vault" | "share" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const needsPrices = check.raw_value <= 0 && !Object.values(check.graded_values).some((v) => (v ?? 0) > 0);

  async function addToVault() {
    if (demo) return setNote("Demo results aren't saved. Sign in to keep checks in your vault.");
    setBusy("vault");
    const r = await setToGrade(check.id, status !== "to_grade");
    setBusy(null);
    if (r.ok) setStatus(r.data.status === "to_grade" ? "to_grade" : "checked");
    else setNote(r.error);
  }

  async function share() {
    if (demo) return setNote("Demo results can't be shared. Sign in to share a real check.");
    setBusy("share");
    const r = await shareCheck(check.id);
    setBusy(null);
    if (!r.ok) return setNote(r.error);
    const url = `${window.location.origin}${r.data.path}`;
    try {
      if (navigator.share) await navigator.share({ title: `${check.card_name} · Grade Check`, url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied. Anyone with it can see this result (no personal info).");
      }
    } catch {
      /* share sheet dismissed */
    }
  }

  return (
    <div className="space-y-4">
      {demo && (
        <p role="status" className="rounded-xl border border-gc-gold/40 bg-gc-gold/10 p-3 text-sm text-gc-gold">
          Demo result: corners, edges and surface are sample scores, not a real grading model. Centering and the money math use your photo and numbers.
        </p>
      )}
      <div className="flex items-center gap-3">
        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt={`${check.card_name} front`} className="h-24 w-[68px] rounded-lg border border-gc-border object-cover" />
        )}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">{check.card_name}</h1>
          <p className="text-sm text-gc-muted">{[check.year, check.set_name, check.card_number && `#${check.card_number}`].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {check.verdict && <VerdictCard verdict={check.verdict} gain={check.gain} confidence={check.confidence} needsPrices={needsPrices} />}
      <GradeBars distribution={check.grade_distribution} confidence={check.confidence} />
      <WhatWeChecked front={check.centering_front} back={check.centering_back} corners={check.corners} edges={check.edges} surface={check.surface} />
      <MoneyMath rawValue={check.raw_value} expectedValue={check.expected_value} fee={check.fee} shipping={check.shipping} gain={check.gain} distribution={check.grade_distribution} gradedValues={check.graded_values} editable={!demo} />
      {note && <p role="status" className="text-sm text-gc-gold">{note}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <GcButton onClick={addToVault} disabled={busy !== null} variant={status === "to_grade" ? "secondary" : "primary"}>
          {busy === "vault" ? <Loader2 className="animate-spin" /> : status === "to_grade" ? <Check /> : <Plus />}
          {status === "to_grade" ? "In your 'To grade' list" : "Add to my vault as 'To grade'"}
        </GcButton>
        <GcButton variant="secondary" onClick={share} disabled={busy !== null}>
          {busy === "share" ? <Loader2 className="animate-spin" /> : <Share2 />}Share result
        </GcButton>
        {onCheckAnother ? (
          <GcButton variant="secondary" onClick={onCheckAnother}><RotateCcw />Check another</GcButton>
        ) : (
          <GcLink variant="secondary" href={demo ? "/grade-check/check?demo=1" : "/grade-check/check"} onClick={() => router.refresh()}><RotateCcw />Check another</GcLink>
        )}
      </div>
      <FinePrint />
    </div>
  );
}
