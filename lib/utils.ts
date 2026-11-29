import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { CardSpec, CardSpecInsert } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function formatUsd(value: number, opts: { compact?: boolean; whole?: boolean } = {}) {
  if (!Number.isFinite(value)) return "—";
  if (opts.compact && Math.abs(value) >= 10_000) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }
  return opts.whole ? usd0.format(value) : usd.format(value);
}

export function formatSignedUsd(value: number) {
  const s = formatUsd(Math.abs(value));
  if (value > 0.004) return `+${s}`;
  if (value < -0.004) return `-${s}`;
  return s;
}

export function formatPct(value: number, digits = 1) {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0.0005 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

/** "2023 Panini Prizm Victor Wembanyama #136 Silver Prizm PSA 10" */
export function canonicalTitle(spec: Pick<CardSpec | CardSpecInsert, "year" | "brand_set" | "subject_name" | "card_number" | "variant" | "grader" | "grade">) {
  const parts = [
    spec.year ? String(spec.year) : "",
    spec.brand_set,
    spec.subject_name,
    spec.card_number ? `#${spec.card_number}` : "",
    spec.variant && spec.variant !== "Base" ? spec.variant : "",
    `${spec.grader} ${formatGrade(spec.grade)}`,
  ];
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

export function formatGrade(grade: number) {
  if (!grade) return "AUTH";
  return Number.isInteger(grade) ? String(grade) : grade.toFixed(1);
}

/** Deterministic 32-bit hash for strings (FNV-1a). */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Seeded PRNG (mulberry32) → [0, 1). */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return "Unexpected error";
}
