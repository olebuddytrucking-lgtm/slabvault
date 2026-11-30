import { Check, Clock } from "lucide-react";
import { SOON_LABEL, type PlanFeature } from "@/lib/plan-features";
import { cn } from "@/lib/utils";

/** Feature list where unbuilt items are visibly marked "Coming soon, included when it ships". */
export function PlanFeatureList({ features, className, compact }: { features: PlanFeature[]; className?: string; compact?: boolean }) {
  return (
    <ul className={cn(compact ? "space-y-2 text-xs" : "space-y-2.5 text-sm", "text-slate-300", className)}>
      {features.map((f) => (
        <li key={f.text} className="flex gap-2">
          {f.soon ? (
            <Clock className={cn("mt-0.5 shrink-0 text-sky-300", compact ? "size-3.5" : "size-4")} aria-hidden />
          ) : (
            <Check className={cn("mt-0.5 shrink-0 text-emerald-400", compact ? "size-3.5" : "size-4")} aria-hidden />
          )}
          <span>
            <span className={f.soon ? "text-slate-200" : undefined}>{f.text}</span>
            {f.soon && (
              <span className="ml-1.5 inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-1.5 py-px align-middle text-[10px] font-semibold text-sky-200">
                {SOON_LABEL}
              </span>
            )}
            {f.note && <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{f.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
