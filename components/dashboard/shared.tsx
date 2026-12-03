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

export function VaultBadge({ vault, label }: { vault?: VaultCode; label?: string }) {
  return <Badge variant="vault">{label ?? (vault ? VAULT_LABELS[vault] : "")}</Badge>;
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

export function GenericSlabMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 62" className={className} aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="42" height="60" rx="3.5" fill="#12161D" stroke="#F2B544" strokeWidth="1.6" />
      <rect x="5.5" y="6" width="33" height="50" rx="1.8" fill="#0A0D12" stroke="#3A4556" strokeWidth="1" />
      <rect x="9" y="12" width="26" height="32" rx="1.2" fill="#1A212C" />
      <rect x="9" y="12" width="26" height="32" rx="1.2" fill="none" stroke="#F2B544" strokeOpacity="0.45" />
      <circle cx="22" cy="28" r="6" fill="none" stroke="#F2B544" strokeWidth="1.3" />
      <circle cx="22" cy="28" r="1.7" fill="#F2B544" />
      <line x1="22" y1="28" x2="25.5" y2="23.5" stroke="#F2B544" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="14" y="48" width="16" height="3.2" rx="0.8" fill="#2A3342" />
    </svg>
  );
}

export function SlabThumb({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  return (
    <div className={cn("flex h-14 w-9 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-700 bg-[#0A0D12]", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <GenericSlabMark className="h-full w-full" />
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
