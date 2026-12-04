import { Check, Clock } from "lucide-react";
import { soonSuffix, type PlanFeature } from "@/lib/plan-features";
import { cn } from "@/lib/utils";

/** Feature list where unbuilt items are visibly marked "Coming soon, included when it ships". */
export function PlanFeatureList({ features, className, compact, tone = "slate" }: { features: PlanFeature[]; className?: string; compact?: boolean; tone?: "slate" | "vault" }) {
  const vault = tone === "vault";
  return (
    <ul className={cn(compact ? "space-y-2 text-xs" : "space-y-2.5 text-sm", vault ? "text-[#E6EDF3]" : "text-slate-300", className)}>
      {features.map((f) => {
        const soon = soonSuffix(f);
        return (
          <li key={f.text} className="flex gap-2">
            {f.soon ? (
              <Clock className={cn("mt-0.5 shrink-0", vault ? "text-[#AEB8C4]" : "text-sky-300", compact ? "size-3.5" : "size-4")} aria-hidden />
            ) : (
              <Check className={cn("mt-0.5 shrink-0", vault ? "text-[#F2B544]" : "text-emerald-400", compact ? "size-3.5" : "size-4")} aria-hidden />
            )}
            <span className="flex min-w-0 flex-col">
              <span className={f.soon && !vault ? "text-slate-200" : undefined}>{f.text}</span>
              {soon && <>{" "}<span className={vault ? "text-[#FFD27A]" : "text-sky-200/90"}>{soon}</span></>}
              {f.note && <>{" "}<span className={cn("mt-0.5 block text-[11px] leading-4", vault ? "text-[#9BA7B4]" : "text-slate-400")}>{f.note}</span></>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
