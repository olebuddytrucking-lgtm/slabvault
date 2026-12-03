"use client";
// Gentle upgrade card for paid-only Legacy features. Website only: Legacy pages never
// render in the Play app (middleware + LegacyFrame), and the link is hidden in demo mode.
import Link from "next/link";
import { Sparkles } from "lucide-react";
import type { LegacyAccessMode } from "@/lib/legacy/types";
import { legacyLapsedMessage, legacyPaidFeatureMessage } from "@/lib/tiers";
import { cn } from "@/lib/utils";
import { card, goldBtn } from "@/components/legacy/ui";

export function LegacyUpgradeCard({ feature, mode, demo, children }: { feature: "split" | "snapshot"; mode: LegacyAccessMode; demo: boolean; children?: React.ReactNode }) {
  const lapsed = mode === "lapsed";
  return (
    <section className={cn(card, "p-5 sm:p-6")} aria-label="Upgrade">
      <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#f2b544]"><Sparkles className="size-4" />{lapsed ? "Renew to use this" : "Collector Pro"}</p>
      <p className="mt-2 max-w-2xl text-[15px] leading-6 text-[#c9d1d9]">{lapsed ? legacyLapsedMessage() : legacyPaidFeatureMessage(feature)}</p>
      {children}
      {!demo && (
        <Link href="/?plans=1" className={cn(goldBtn, "mt-4")}>{lapsed ? "Renew" : "See plans"}</Link>
      )}
    </section>
  );
}
