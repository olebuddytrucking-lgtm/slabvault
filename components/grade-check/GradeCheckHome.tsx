import Link from "next/link";
import { ChevronRight, Images, Layers, ScanLine } from "lucide-react";
import { rangeLabelOf } from "@/lib/grading/combine";
import type { GradeHomeData } from "@/lib/services/grade-check";
import { GcCard, GcLink, money, VerdictChip } from "@/components/grade-check/ui";
import type { GradeCheck } from "@/types/database";

function CheckRow({ c, url, href }: { c: GradeCheck; url: string | undefined; href: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-16 items-center gap-3 rounded-xl p-2 hover:bg-gc-bg/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-blue">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="h-14 w-10 shrink-0 rounded-md border border-gc-border object-cover" loading="lazy" />
        ) : (
          <span className="h-14 w-10 shrink-0 rounded-md border border-gc-border bg-gc-bg" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{c.card_name}</span>
          <span className="tabular block text-sm text-gc-muted">{rangeLabelOf(c.grade_distribution)} · {money(c.gain, true)}</span>
        </span>
        <VerdictChip verdict={c.verdict} />
        <ChevronRight className="size-5 text-gc-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** Grade Check home: headline, actions, free-checks badge, To-grade list, recent checks. */
export function GradeCheckHome({ data, demo }: { data: GradeHomeData; demo: boolean }) {
  const base = demo ? "/grade-check/demo" : "/grade-check";
  const checkHref = demo ? "/grade-check/check?demo=1" : "/grade-check/check";
  const isPro = data.tier !== "free";
  const toGrade = data.checks.filter((c) => c.status === "to_grade");
  const imgFor = (c: GradeCheck) => (c.front_image_path ? data.imageUrls[c.front_image_path] : undefined);
  return (
    <div className="space-y-5">
      {data.setupPending && (
        <p role="status" className="rounded-xl border border-gc-gold/40 bg-gc-gold/10 p-3 text-sm text-gc-gold">
          {demo ? "Demo mode: sample checks, nothing is saved." : "Grade Check is warming up. You're seeing sample checks, and new checks run as demos until setup finishes."}
        </p>
      )}
      <section className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">Is this card worth grading?</h1>
          {data.quota.limit != null ? (
            <span className="rounded-full border border-gc-gold/40 bg-gc-gold/10 px-3 py-1.5 text-sm font-semibold text-gc-gold">
              {data.quota.remaining} of {data.quota.limit} free checks left
            </span>
          ) : (
            <span className="rounded-full border border-gc-green/40 bg-gc-green/10 px-3 py-1.5 text-sm font-semibold text-gc-green">Unlimited checks</span>
          )}
        </div>
        <p className="text-gc-muted">Snap the front and back of a raw card. We estimate the grade, do the money math after fees, and tell you: grade it, sell raw, or keep.</p>
        <GcLink href={checkHref} className="w-full text-base sm:w-auto"><ScanLine />Check a card</GcLink>
        <div className="grid grid-cols-2 gap-3">
          <GcLink variant="secondary" href={checkHref}><Images />Upload photos</GcLink>
          <GcLink variant="secondary" href={isPro && !demo ? "/grade-check/batch" : "/upgrade?from=batch"}>
            <Layers />Batch a stack · Pro
          </GcLink>
        </div>
      </section>

      {toGrade.length > 0 && (
        <GcCard>
          <h2 className="text-lg font-semibold">To grade <span className="text-gc-muted">({toGrade.length})</span></h2>
          <p className="text-sm text-gc-muted">Cards you&apos;ve set aside to send in.</p>
          <ul className="mt-2 divide-y divide-gc-border">{toGrade.map((c) => <CheckRow key={c.id} c={c} url={imgFor(c)} href={`${base}/${c.id}`} />)}</ul>
        </GcCard>
      )}

      <GcCard>
        <h2 className="text-lg font-semibold">Recent checks</h2>
        {data.checks.length === 0 ? (
          <p className="py-6 text-center text-gc-muted">No checks yet. Tap “Check a card” to start.</p>
        ) : (
          <ul className="mt-2 divide-y divide-gc-border">{data.checks.slice(0, 20).map((c) => <CheckRow key={c.id} c={c} url={imgFor(c)} href={`${base}/${c.id}`} />)}</ul>
        )}
      </GcCard>
    </div>
  );
}
