"use client";
import { Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VAULT_LABELS } from "@/lib/constants";
import { cn, formatGrade, formatPct, formatSignedUsd } from "@/lib/utils";
import type { ArbitrageConfidence, CardSpec, VaultCode } from "@/types/database";
import { useTwa } from "@/components/twa-provider";

export function GradeBadge({ spec }: { spec: Pick<CardSpec, "grader" | "grade"> }) {
  return <Badge variant="grade">{spec.grader} {formatGrade(spec.grade)}</Badge>;
}

export function VaultBadge({ vault }: { vault: VaultCode }) {
  return <Badge variant="vault">{VAULT_LABELS[vault]}</Badge>;
}

export function CategoryBadge({ spec }: { spec: Pick<CardSpec, "category" | "sport_or_game"> }) {
  return <Badge variant={spec.category === "tcg" ? "tcg" : "info"}>{spec.sport_or_game}</Badge>;
}

export function PnlBadge({ value, pct }: { value: number; pct?: number }) {
  const v = value > 0.004 ? "gain" : value < -0.004 ? "loss" : "default";
  return (
    <Badge variant={v} className="tabular">
      {formatSignedUsd(value)}
      {pct !== undefined && <span className="opacity-75">({formatPct(pct)})</span>}
    </Badge>
  );
}

export function ConfidenceBadge({ c }: { c: ArbitrageConfidence }) {
  return <Badge variant={c === "high" ? "gain" : c === "medium" ? "vault" : "muted"}>{c.toUpperCase()}</Badge>;
}

export function SlabThumb({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  return (
    <div className={cn("flex h-14 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-700 bg-slate-800", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span className="text-[9px] text-slate-500">NO IMG</span>
      )}
    </div>
  );
}

export function LockedPanel({ title, body, onUpgrade }: { title: string; body: string; onUpgrade: () => void }) {
  const twa = useTwa();
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 p-8 text-center">
      <Lock className="size-6 text-amber-400" />
      <div>
        <p className="font-semibold text-slate-100">{title}</p>
        <p className="mt-1 max-w-md text-sm text-slate-400">{body}</p>
      </div>
      {!twa && (
      <Button variant="amber" size="sm" onClick={onUpgrade}>
        See plans
      </Button>
      )}
    </div>
  );
}
