import Link from "next/link";
import { GRADE_CHECK_FINE_PRINT } from "@/config/grade-check";
import { rangeLabelOf } from "@/lib/grading/combine";
import { valueAtGrade, verdictReason } from "@/lib/grading/money";
import { cn } from "@/lib/utils";
import type { CenteringReading, FactorReading, GradeConfidence, GradeProbability, GradeVerdict, GradedValues } from "@/types/database";
import { ConfidenceChip, GcCard, money, VERDICT_STYLE } from "@/components/grade-check/ui";

export function VerdictCard({ verdict, gain, confidence, needsPrices }: { verdict: GradeVerdict; gain: number; confidence: GradeConfidence | null; needsPrices?: boolean }) {
  const v = VERDICT_STYLE[verdict];
  return (
    <section aria-label="Verdict" className={cn("gc-verdict-in rounded-3xl border p-5 sm:p-6", v.card)}>
      <p className="text-xs font-medium uppercase tracking-widest text-gc-muted">Our verdict</p>
      <h2 className="mt-1 font-display text-5xl font-bold leading-none sm:text-6xl">{v.label}</h2>
      <p className="mt-3 text-[15px] leading-relaxed text-gc-text">{verdictReason(verdict, gain, confidence, needsPrices)}</p>
    </section>
  );
}

export function GradeBars({ distribution, confidence }: { distribution: GradeProbability[]; confidence: GradeConfidence | null }) {
  return (
    <GcCard>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-widest text-gc-muted">Likely grade</p>
          <p className="font-display text-3xl font-bold">{rangeLabelOf(distribution)}</p>
        </div>
        <ConfidenceChip confidence={confidence} />
      </div>
      <ul className="mt-4 space-y-3" aria-label="Chance of each grade">
        {distribution.map((d, i) => (
          <li key={d.grade} className="grid grid-cols-[64px_1fr_44px] items-center gap-3">
            <span className="font-display text-sm font-semibold">PSA {d.grade}</span>
            <span className="h-3 overflow-hidden rounded-full bg-gc-bg" role="presentation">
              <span className="gc-bar block h-full rounded-full bg-gc-gold" style={{ width: `${d.pct}%`, animationDelay: `${i * 120}ms` }} />
            </span>
            <span className="tabular text-right text-sm text-gc-muted">{d.pct}%</span>
          </li>
        ))}
      </ul>
    </GcCard>
  );
}

function Factor({ title, children, score }: { title: string; children: React.ReactNode; score?: number }) {
  return (
    <div className="rounded-xl border border-gc-border bg-gc-bg/60 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {score != null && <span className="tabular font-display text-sm text-gc-gold">{score.toFixed(1)}</span>}
      </div>
      <div className="mt-1 text-sm leading-snug text-gc-muted">{children}</div>
    </div>
  );
}

export function WhatWeChecked({ front, back, corners, edges, surface }: { front: CenteringReading | null; back: CenteringReading | null; corners: FactorReading | null; edges: FactorReading | null; surface: FactorReading | null }) {
  return (
    <GcCard>
      <h2 className="text-lg font-semibold">What we checked</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Factor title="Centering">
          {front ? (
            <>
              <span className="tabular text-gc-text">Front {front.lrLabel} · {front.tbLabel}</span>
              <br />
              {back ? <span className="tabular">Back {back.lrLabel} · {back.tbLabel}</span> : <span>No back photo</span>}
              <br />
              <span>Allows up to PSA {back ? Math.min(front.maxGrade, back.maxGrade) : front.maxGrade}</span>
            </>
          ) : (
            "—"
          )}
        </Factor>
        <Factor title="Corners" score={corners?.score}>{corners?.notes || "—"}</Factor>
        <Factor title="Edges" score={edges?.score}>{edges?.notes || "—"}</Factor>
        <Factor title="Surface" score={surface?.score}>{surface?.notes || "—"}</Factor>
      </div>
    </GcCard>
  );
}

export function MoneyMath({ rawValue, expectedValue, fee, shipping, gain, distribution, gradedValues, editable }: { rawValue: number; expectedValue: number; fee: number | null; shipping: number | null; gain: number; distribution: GradeProbability[]; gradedValues: GradedValues | null; editable?: boolean }) {
  const rows: [string, string, string?][] = [["Sell raw today", money(rawValue)]];
  rows.push(["Expected graded value", money(expectedValue), gradedValues ? distribution.map((d) => `${d.pct}% × ${money(valueAtGrade(d.grade, gradedValues, rawValue))}`).join(" + ") : "Probability-weighted"]);
  if (fee != null) rows.push(["Grading fee", `−${money(fee)}`]);
  if (shipping != null) rows.push(["Shipping & insurance", `−${money(shipping)}`]);
  return (
    <GcCard>
      <h2 className="text-lg font-semibold">The money math</h2>
      <dl className="mt-3 divide-y divide-gc-border">
        {rows.map(([k, v, hint]) => (
          <div key={k} className="flex items-start justify-between gap-3 py-2.5">
            <dt className="text-sm">
              {k}
              {hint && <span className="block text-xs text-gc-muted">{hint}</span>}
            </dt>
            <dd className="tabular font-display text-base">{v}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="text-sm font-semibold">Gain vs. selling raw</dt>
          <dd className={cn("tabular font-display text-2xl font-bold", gain > 0 ? "text-gc-green" : "text-gc-muted")}>{money(gain, true)}</dd>
        </div>
      </dl>
      {editable && (
        <Link href="/settings#fees" className="inline-flex min-h-12 items-center text-sm font-semibold text-gc-blue hover:underline">
          Edit my grading fee and shipping
        </Link>
      )}
    </GcCard>
  );
}

export function FinePrint() {
  return <p className="rounded-xl border border-gc-border bg-gc-bg/60 p-3 text-xs leading-relaxed text-gc-muted">{GRADE_CHECK_FINE_PRINT}</p>;
}
