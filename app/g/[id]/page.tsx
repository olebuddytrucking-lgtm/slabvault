import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { gcFontClass } from "@/lib/fonts";
import { loadPublicCheck } from "@/lib/services/public-check";
import { rangeLabelOf } from "@/lib/grading/combine";
import { GcShell } from "@/components/grade-check/GcShell";
import { FinePrint, GradeBars, MoneyMath, VerdictCard, WhatWeChecked } from "@/components/grade-check/ResultParts";
import { GcLink } from "@/components/grade-check/ui";
import { VERDICT_LABEL } from "@/lib/grading/money";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const r = await loadPublicCheck(id);
  if (!r) return { title: "Grade Check | SlabVault", robots: { index: false } };
  const t = `${r.check.card_name}: ${r.check.verdict ? VERDICT_LABEL[r.check.verdict] : "Checked"} · ${rangeLabelOf(r.check.grade_distribution)}`;
  return { title: `${t} | SlabVault Grade Check`, description: "A SlabVault Grade Check result.", robots: { index: false }, openGraph: { title: t, type: "article" } };
}

/** Public share page. Shows no personal info (no name, email, fee or back photo). */
export default async function SharedResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await loadPublicCheck(id);
  if (!r) notFound();
  const c = r.check;
  return (
    <div className={`gc ${gcFontClass}`}>
      <GcShell signedIn={false}>
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            {r.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.imageUrl} alt={`${c.card_name} front`} className="h-28 w-20 rounded-lg border border-gc-border object-cover" />
            )}
            <div>
              <p className="text-xs uppercase tracking-widest text-gc-muted">Shared Grade Check</p>
              <h1 className="text-2xl font-semibold">{c.card_name}</h1>
              <p className="text-sm text-gc-muted">{[c.year, c.set_name, c.card_number && `#${c.card_number}`].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          {c.verdict && <VerdictCard verdict={c.verdict} gain={c.gain} confidence={c.confidence} />}
          <GradeBars distribution={c.grade_distribution} confidence={c.confidence} />
          <WhatWeChecked front={c.centering_front} back={c.centering_back} corners={c.corners} edges={c.edges} surface={c.surface} />
          <MoneyMath rawValue={c.raw_value} expectedValue={c.expected_value} fee={null} shipping={null} gain={c.gain} distribution={c.grade_distribution} gradedValues={null} />
          <GcLink href="/grade-check" className="w-full">Check your own card</GcLink>
          <FinePrint />
        </div>
      </GcShell>
    </div>
  );
}
