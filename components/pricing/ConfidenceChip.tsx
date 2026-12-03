import { CONFIDENCE_LABELS, type Confidence } from "@/lib/pricing/fairValue";
import { cn } from "@/lib/utils";
import { CONFIDENCE_BY_COLLECTORS, MIN_COLLECTORS_FOR_SHARED_VALUE } from "@/config/pricing-pool";

const STYLES: Record<Confidence, string> = {
  high: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  low: "border-slate-600 bg-slate-800 text-slate-300",
  none: "border-slate-600 bg-transparent text-slate-400",
};

const HELP: Record<Confidence, string> = {
  high: `${CONFIDENCE_BY_COLLECTORS.high} or more different collectors have recent sales of this exact card, grade and grader`,
  medium: `${CONFIDENCE_BY_COLLECTORS.medium} to ${CONFIDENCE_BY_COLLECTORS.high - 1} different collectors have recent sales of this exact card, grade and grader`,
  low: `${MIN_COLLECTORS_FOR_SHARED_VALUE} to ${CONFIDENCE_BY_COLLECTORS.medium - 1} different collectors, or only your own sales`,
  none: `Not enough sales yet: fewer than ${MIN_COLLECTORS_FOR_SHARED_VALUE} different collectors`,
};

/** `short` drops the word "confidence" on small tiles (the full meaning stays in the title/aria label). */
export function ConfidenceChip({ confidence, className, short }: { confidence: Confidence; className?: string; short?: boolean }) {
  return (
    <span
      title={HELP[confidence]}
      aria-label={`${CONFIDENCE_LABELS[confidence]} confidence: ${HELP[confidence]}`}
      className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap", STYLES[confidence], className)}
    >
      <span className={cn("size-1.5 rounded-full", confidence === "high" ? "bg-emerald-400" : confidence === "medium" ? "bg-amber-400" : confidence === "low" ? "bg-slate-400" : "border border-slate-500")} />
      {CONFIDENCE_LABELS[confidence]}{short ? "" : " confidence"}
    </span>
  );
}
