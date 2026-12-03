// Heir Guide renderer. No hooks, so the same component renders the owner's guide now
// and (Phase 2) the preview-as-contact and the frozen shared copy.
import { AlertTriangle, Lock, MapPin, ShieldCheck, Tag, Users } from "lucide-react";
import { LEGACY_DISCLAIMER } from "@/config/legacy";
import { LOWBALL_TIPS, money, type GuideSlab, type HeirGuide } from "@/lib/legacy/guide";
import { cn } from "@/lib/utils";

const card = "rounded-2xl border border-[#2a313c] bg-[#11161d] print:border-neutral-300 print:bg-white";
const h2 = "font-display flex items-center gap-2 text-xl font-semibold text-[#e6edf3] print:text-black";

function Disclaimer() {
  return (
    <p role="note" className="flex items-start gap-2 rounded-2xl border border-[#f2b544]/50 bg-[#f2b544]/[0.07] px-4 py-3 text-[15px] leading-6 text-[#f2d28b] print:text-black">
      <ShieldCheck className="mt-1 size-4 shrink-0" />
      <span>{LEGACY_DISCLAIMER}</span>
    </p>
  );
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Phoenix" });
}

function SlabLine({ s, owner }: { s: GuideSlab; owner: boolean }) {
  return (
    <li className="border-t border-[#2a313c] py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-[15px] font-medium text-[#e6edf3] print:text-black">{s.title}</p>
        <p className="text-[15px] tabular-nums text-[#e6edf3] print:text-black">{money(s.value)}</p>
      </div>
      <p className="mt-0.5 text-[13px] text-[#9ba7b4]">
        {s.grader} {s.grade} · cert {s.cert} · {s.vaultLabel} · {s.decision === "undecided" ? "Not decided" : s.decision === "keep" ? "Keep" : "Sell"} · {s.basisLabel}
      </p>
      {s.note && (
        <p className="mt-1.5 text-[15px] italic leading-6 text-[#c9d1d9] print:text-black">
          &ldquo;{s.note}&rdquo; {owner && s.notePrivate && <span className="not-italic"><Lock className="inline size-3" /> private note</span>}
        </p>
      )}
      {owner && s.isPrivate && <p className="mt-1 text-[13px] text-[#f2d28b]"><Lock className="inline size-3" /> Private: left out of anything shared later.</p>}
    </li>
  );
}

export function HeirGuideView({ guide }: { guide: HeirGuide }) {
  const owner = guide.audience === "owner";
  const jump = [
    ["start", "Start here"],
    ["glance", "At a glance"],
    ["where", "What's where"],
    ["who", "Who gets what"],
    ["sell", "Slabs to sell"],
    ["lowball", "Avoid lowballs"],
  ] as const;
  return (
    <article className="space-y-6" aria-label="Heir Guide">
      {guide.preview && (
        <p className="inline-flex items-center gap-2 rounded-full border border-[#f2b544]/60 px-3 py-1 text-sm font-semibold uppercase tracking-wide text-[#f2b544]">Preview · up to 3 slabs</p>
      )}
      <Disclaimer />

      <nav aria-label="Jump to" className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto bg-[#0a0d12]/95 px-4 py-2 backdrop-blur print:hidden">
        {jump.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-[#2a313c] px-4 text-sm text-[#aeb8c4] hover:text-[#e6edf3]">{label}</a>
        ))}
      </nav>

      <section id="start" className="scroll-mt-16 space-y-3">
        <h2 className={h2}>Start here</h2>
        <div className={cn(card, "p-4")}>
          {guide.instructions ? (
            <p className="whitespace-pre-line text-[15px] leading-7 text-[#e6edf3] print:text-black">{guide.instructions}</p>
          ) : (
            <p className="text-[15px] text-[#9ba7b4]">{owner ? "No start-here note yet. Add one from the Binder (\u201cStart-here note\u201d)." : "No note was left."}</p>
          )}
        </div>
        {guide.attorney && (
          <div className={cn(card, "p-4")}>
            <p className="text-sm text-[#9ba7b4]">Estate attorney or executor</p>
            <p className="text-[15px] font-medium text-[#e6edf3] print:text-black">{guide.attorney.name}</p>
            {guide.attorney.contact && <p className="text-[15px] text-[#e6edf3] print:text-black">{guide.attorney.contact}</p>}
          </div>
        )}
      </section>

      <section id="glance" className="scroll-mt-16 space-y-3">
        <h2 className={h2}>The collection at a glance</h2>
        <div className={cn(card, "grid grid-cols-2 gap-4 p-4 md:grid-cols-4")}>
          <div className="col-span-2 md:col-span-1">
            <p className="text-sm text-[#9ba7b4]">Estimated value</p>
            <p className="font-display text-3xl font-semibold text-[#f2b544] print:text-black">{money(guide.totals.value)}</p>
            <p className="text-[13px] text-[#9ba7b4]">{guide.totals.count} slab{guide.totals.count === 1 ? "" : "s"} · as of {fmtDate(guide.asOf)}</p>
          </div>
          <div><p className="text-sm text-[#9ba7b4]">Keep</p><p className="text-2xl font-semibold text-[#e6edf3] print:text-black">{guide.totals.keep}</p></div>
          <div><p className="text-sm text-[#9ba7b4]">Sell</p><p className="text-2xl font-semibold text-[#e6edf3] print:text-black">{guide.totals.sell}</p></div>
          <div><p className="text-sm text-[#9ba7b4]">Not decided</p><p className="text-2xl font-semibold text-[#e6edf3] print:text-black">{guide.totals.undecided}</p></div>
        </div>
        {guide.byHeir.length > 0 && (
          <ul className={cn(card, "divide-y divide-[#2a313c] px-4")}>
            {guide.byHeir.map((h) => (
              <li key={h.heirId ?? "none"} className="flex items-center justify-between gap-3 py-3">
                <span className="text-[15px] text-[#e6edf3] print:text-black">{h.name}{h.relationship ? <span className="text-[#9ba7b4]"> · {h.relationship}</span> : null}</span>
                <span className="text-[15px] tabular-nums text-[#e6edf3] print:text-black">{money(h.total)} <span className="text-[13px] text-[#9ba7b4]">({h.slabs.length})</span></span>
              </li>
            ))}
          </ul>
        )}
        {guide.totals.lowConfidence > 0 && (
          <p className="text-[13px] leading-5 text-[#9ba7b4]">{guide.totals.lowConfidence} of these values aren&apos;t based on enough recent sales (they use your own estimate, what you paid, or only a few sales). Treat them as rough.</p>
        )}
        {owner && guide.preview && guide.unplannedCount > 0 && <p className="text-[13px] text-[#9ba7b4]">{guide.unplannedCount} more slab{guide.unplannedCount === 1 ? "" : "s"} in your vault aren&apos;t in this preview.</p>}
      </section>

      <section id="where" className="scroll-mt-16 space-y-3">
        <h2 className={h2}><MapPin className="size-5 text-[#f2b544]" />What&apos;s where</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {guide.byLocation.map((loc) => (
            <div key={loc.vault} className={cn(card, "p-4")}>
              <p className="text-[15px] font-semibold text-[#e6edf3] print:text-black">{loc.label} <span className="font-normal text-[#9ba7b4]">· {loc.slabs.length} slab{loc.slabs.length === 1 ? "" : "s"}</span></p>
              {loc.accountEmails.length > 0 && <p className="mt-1 text-[13px] text-[#aeb8c4]">Account email: {loc.accountEmails.join(", ")}</p>}
              <ul className="mt-2 space-y-1.5">
                {loc.slabs.map((s) => (
                  <li key={s.id} className="text-[14px] leading-5 text-[#c9d1d9] print:text-black">
                    {s.title}
                    {s.safeLocation && (
                      <span className="block text-[13px] text-[#9ba7b4]">
                        In the safe: {s.safeLocation}
                        {owner && s.safeLocationPrivate && <span className="ml-1 text-[#f2d28b]"><Lock className="inline size-3" /> private, only you see this</span>}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section id="who" className="scroll-mt-16 space-y-3">
        <h2 className={h2}><Users className="size-5 text-[#f2b544]" />Who gets what</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {guide.byHeir.map((h) => (
            <div key={h.heirId ?? "none"} className={cn(card, "p-4")}>
              <p className="text-[15px] font-semibold text-[#e6edf3] print:text-black">{h.name}{h.relationship ? <span className="font-normal text-[#9ba7b4]"> · {h.relationship}</span> : null}</p>
              {h.slabs.length ? <ul>{h.slabs.map((s) => <SlabLine key={s.id} s={s} owner={owner} />)}</ul> : <p className="mt-1 text-[14px] text-[#9ba7b4]">No slabs yet.</p>}
            </div>
          ))}
        </div>
      </section>

      <section id="sell" className="scroll-mt-16 space-y-3">
        <h2 className={h2}><Tag className="size-5 text-[#f2b544]" />Slabs to sell</h2>
        {guide.toSell.length === 0 ? (
          <p className={cn(card, "p-4 text-[15px] text-[#9ba7b4]")}>No slabs are marked &ldquo;Sell&rdquo; yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {guide.toSell.map((s) => (
              <div key={s.id} className={cn(card, "space-y-2 p-4")}>
                <p className="text-[15px] font-semibold leading-5 text-[#e6edf3] print:text-black">{s.title}</p>
                <p className="text-[13px] text-[#9ba7b4]">{s.grader} {s.grade} · cert {s.cert} · now in {s.vaultLabel}</p>
                <p className="text-[15px] text-[#e6edf3] print:text-black">Estimated value: <strong>{money(s.value)}</strong> <span className="text-[13px] text-[#9ba7b4]">({s.basisLabel})</span></p>
                {s.sell && (
                  <>
                    <p className="text-[15px] text-[#e6edf3] print:text-black">
                      Best place to sell: <strong className="text-[#f2d28b] print:text-black">{s.sell.bestLabel}</strong>
                      {s.sell.net != null && <> · you&apos;d keep about <strong>{money(s.sell.net)}</strong> after fees</>}
                    </p>
                    {s.sell.moveWarning && (
                      <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[14px] leading-5 text-amber-100 print:text-black">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />{s.sell.moveWarning}
                      </p>
                    )}
                    <div className="rounded-xl border border-[#2a313c] bg-[#0d1117] px-3 py-2.5 print:bg-white">
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#f2b544]">What a fair offer looks like · {s.sell.label}</p>
                      <p className="mt-1 text-[15px] leading-6 text-[#e6edf3] print:text-black">{s.sell.offer.text}</p>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="text-[13px] text-[#9ba7b4]">Net payouts use each platform&apos;s published fees (last checked {guide.feesLastChecked}) and estimated insured shipping. Fees change, so check before selling.</p>
      </section>

      <section id="lowball" className="scroll-mt-16 space-y-3">
        <h2 className={h2}>How to avoid getting lowballed</h2>
        <ul className={cn(card, "list-disc space-y-2 py-4 pl-9 pr-4 text-[15px] leading-6 text-[#e6edf3] marker:text-[#f2b544] print:text-black")}>
          {LOWBALL_TIPS.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </section>

      <Disclaimer />
    </article>
  );
}
