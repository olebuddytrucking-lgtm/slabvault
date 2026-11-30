import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { GradeConfidence, GradeVerdict } from "@/types/database";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-semibold transition-[background,transform,opacity] active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-blue disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0";
const variants: Record<Variant, string> = {
  primary: "bg-gc-gold text-gc-bg hover:brightness-105",
  secondary: "border border-gc-border bg-gc-card text-gc-text hover:bg-[#1c2330]",
  ghost: "text-gc-text hover:bg-gc-card",
  danger: "border border-gc-red/50 bg-gc-red/10 text-gc-red hover:bg-gc-red/20",
};

export function GcButton({ variant = "primary", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={cn(base, variants[variant], className)} {...props} />;
}

export function GcLink({ variant = "primary", className, href, children, ...rest }: { variant?: Variant; className?: string; href: string; children: React.ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={cn(base, variants[variant], className)} {...rest}>
      {children}
    </Link>
  );
}

export function GcCard({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-gc-border bg-gc-card p-4 sm:p-5", className)} {...props} />;
}

export const VERDICT_STYLE: Record<GradeVerdict, { label: string; chip: string; card: string }> = {
  grade_it: { label: "Grade it", chip: "bg-gc-green/15 text-gc-green border-gc-green/40", card: "border-gc-green/50 bg-gradient-to-br from-gc-green/15 to-gc-card" },
  sell_raw: { label: "Sell raw", chip: "bg-gc-blue/15 text-gc-blue border-gc-blue/40", card: "border-gc-blue/50 bg-gradient-to-br from-gc-blue/15 to-gc-card" },
  keep: { label: "Keep", chip: "bg-gc-gold/15 text-gc-gold border-gc-gold/40", card: "border-gc-gold/50 bg-gradient-to-br from-gc-gold/15 to-gc-card" },
};

export function VerdictChip({ verdict }: { verdict: GradeVerdict | null }) {
  if (!verdict) return null;
  const v = VERDICT_STYLE[verdict];
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold", v.chip)}>{v.label}</span>;
}

export function ConfidenceChip({ confidence }: { confidence: GradeConfidence | null }) {
  if (!confidence) return null;
  const tone = confidence === "high" ? "text-gc-green border-gc-green/40" : confidence === "medium" ? "text-gc-gold border-gc-gold/40" : "text-gc-muted border-gc-border";
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize", tone)}>{confidence} confidence</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("gc-skeleton rounded-xl", className)} />;
}

export const money = (n: number, signed = false) => {
  const s = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 }).format(Math.abs(n));
  if (!signed) return n < 0 ? `−${s}` : s;
  return n > 0 ? `+${s}` : n < 0 ? `−${s}` : s;
};
