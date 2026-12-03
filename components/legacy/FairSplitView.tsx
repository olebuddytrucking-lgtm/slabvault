"use client";
// Fair Split (plan S3). The suggestion is worked out here in the browser and nothing is
// saved until Accept. Accept saves only "who gets it" (heir) on slabs with no heir yet.
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Lock, RotateCcw, Scale, Sparkles, X } from "lucide-react";
import { acceptLegacySplit, undoLegacySplit } from "@/app/actions/legacy";
import { useToast } from "@/components/ui/toast";
import { differenceText, moneyFromCents, suggestFairSplit, summarizeAssignment, type SplitSlab } from "@/lib/legacy/fair-split";
import type { BinderSlab } from "@/lib/legacy/load";
import type { LegacyAccessMode, LegacyEntry, LegacyHeir } from "@/lib/legacy/types";
import { cn } from "@/lib/utils";
import { card, ghostBtn, goldBtn } from "@/components/legacy/ui";
import { LegacyUpgradeCard } from "@/components/legacy/UpgradeCard";

const UNDO_KEY = "sv_legacy_split_undo";
const UNDO_MS = 30 * 60 * 1000;

interface UndoRecord {
  at: number;
  assignments: { slabId: string; heirId: string }[];
  created: string[];
}

function readUndo(): UndoRecord | null {
  try {
    const raw = sessionStorage.getItem(UNDO_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as UndoRecord;
    return Date.now() - r.at < UNDO_MS && Array.isArray(r.assignments) ? r : null;
  } catch {
    return null;
  }
}

const VERDICT_WORDS = { very_even: "Very even", close: "Close", uneven: "Uneven" } as const;

export function FairSplitView({
  slabs,
  heirs,
  entries,
  mode,
  available,
  demo,
}: {
  slabs: BinderSlab[];
  heirs: LegacyHeir[];
  entries: LegacyEntry[];
  mode: LegacyAccessMode;
  available: boolean;
  demo: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = React.useTransition();
  const [proposal, setProposal] = React.useState<Record<string, string> | null>(null);
  const [words, setWords] = React.useState<string | null>(null);
  const [oneByOne, setOneByOne] = React.useState(false);
  const [undo, setUndo] = React.useState<UndoRecord | null>(null);
  React.useEffect(() => setUndo(readUndo()), []);
  React.useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(readUndo()), Math.max(0, undo.at + UNDO_MS - Date.now()));
    return () => clearTimeout(t);
  }, [undo]);

  const entryBySlab = React.useMemo(() => new Map(entries.map((e) => [e.user_slab_id, e])), [entries]);
  const heirList = React.useMemo(() => heirs.map((h) => ({ id: h.id, name: h.first_name })), [heirs]);
  const splitSlabs: SplitSlab[] = React.useMemo(
    () =>
      slabs
        .filter((s) => !entryBySlab.get(s.id)?.is_private)
        .map((s) => ({ id: s.id, cert: s.cert, title: s.title, valueCents: s.value > 0 ? Math.round(s.value * 100) : null, assignedHeirId: entryBySlab.get(s.id)?.heir_id ?? null })),
    [slabs, entryBySlab],
  );
  const privateCount = slabs.length - splitSlabs.length;
  const lockedIds = new Set(splitSlabs.filter((s) => s.assignedHeirId).map((s) => s.id));
  const slabById = new Map(slabs.map((s) => [s.id, s]));

  if (mode !== "full") {
    return (
      <LegacyUpgradeCard feature="split" mode={mode} demo={demo}>
        <p className="mt-2 max-w-2xl text-[15px] leading-6 text-[#9ba7b4]">Fair Split suggests who gets which slab so everyone ends up with about the same value. Slabs you already chose stay put, and nothing changes until you accept.</p>
      </LegacyUpgradeCard>
    );
  }
  if (heirs.length < 2) {
    return (
      <section className={cn(card, "p-5")}>
        <h2 className="font-display flex items-center gap-2 text-xl font-semibold text-[#e6edf3]"><Scale className="size-5 text-[#f2b544]" />Fair Split</h2>
        <p className="mt-2 text-[15px] leading-6 text-[#aeb8c4]">Add at least two people in your Binder, and Fair Split will suggest an even split by value.</p>
        <Link href="/legacy" className={cn(goldBtn, "mt-4")}>Go to my Binder</Link>
      </section>
    );
  }

  const assignment: Record<string, string | null> = {};
  for (const s of splitSlabs) assignment[s.id] = s.assignedHeirId ?? proposal?.[s.id] ?? null;
  const summary = summarizeAssignment(heirList, splitSlabs, assignment);
  const unassigned = splitSlabs.filter((s) => !assignment[s.id]);
  const proposedIds = proposal ? Object.keys(proposal).filter((id) => !lockedIds.has(id)) : [];

  const suggest = () => {
    const r = suggestFairSplit(heirList, splitSlabs);
    const p: Record<string, string> = {};
    for (const id of r.suggested) p[id] = r.assignment[id]!;
    setProposal(p);
    setWords(r.words);
    setOneByOne(false);
  };

  const accept = (ids: string[]) =>
    start(async () => {
      const items = ids.filter((id) => proposal?.[id]).map((id) => ({ slabId: id, heirId: proposal![id]! }));
      if (!items.length) return;
      const res = await acceptLegacySplit({ assignments: items });
      if (!res.ok) {
        toast("error", res.error);
        return;
      }
      const rec: UndoRecord = { at: Date.now(), assignments: res.data.assignments, created: res.data.created };
      try {
        sessionStorage.setItem(UNDO_KEY, JSON.stringify(rec));
      } catch {
        /* private mode: undo stays available until the page closes */
      }
      setUndo(rec);
      setProposal((p) => {
        if (!p) return p;
        const next = { ...p };
        for (const i of items) delete next[i.slabId];
        return Object.keys(next).length ? next : null;
      });
      const skipped = res.data.skipped.length;
      toast("success", `Saved ${res.data.assigned.length} slab${res.data.assigned.length === 1 ? "" : "s"}.${skipped ? ` ${skipped} already had someone and were left as they were.` : ""}`);
      router.refresh();
    });

  const undoLast = () =>
    start(async () => {
      if (!undo) return;
      const res = await undoLegacySplit({ assignments: undo.assignments, created: undo.created });
      if (!res.ok) {
        toast("error", res.error);
        return;
      }
      try {
        sessionStorage.removeItem(UNDO_KEY);
      } catch {
        /* ignore */
      }
      setUndo(null);
      toast("success", "Put back the way it was.");
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <section className={cn(card, "p-4 sm:p-5")}>
        <h2 className="font-display flex items-center gap-2 text-xl font-semibold text-[#e6edf3]"><Scale className="size-5 text-[#f2b544]" />Fair Split</h2>
        <p className="mt-1 max-w-3xl text-[15px] leading-6 text-[#aeb8c4]">
          Splits the slabs that don&apos;t have anyone yet so each person ends up with about the same estimated value. Slabs you already chose keep their <Lock className="inline size-3.5" /> lock and never move. Nothing is saved until you accept.
        </p>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[15px]">
          {summary.totalCents > 0 ? (
            <>
              <span className="font-semibold text-[#f2d28b]">{differenceText(summary.differenceCents, summary.differencePct)}</span>
              <span className="text-[#9ba7b4]">{proposal && words ? words : VERDICT_WORDS[summary.verdict]}</span>
            </>
          ) : (
            <span className="font-semibold text-[#f2d28b]">Nothing split yet</span>
          )}
          <span className="text-[#9ba7b4]">{proposal ? `${proposedIds.length} suggested, not saved yet` : `${unassigned.length} not decided`}</span>
        </div>
        {privateCount > 0 && <p className="mt-1 text-[13px] text-[#9ba7b4]">{privateCount} private slab{privateCount === 1 ? " is" : "s are"} left out of the split.</p>}
        {!available && <p className="mt-2 text-[13px] text-amber-200">Saving isn&apos;t switched on for this site yet, so Accept won&apos;t save.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={goldBtn} onClick={suggest} disabled={pending || (!unassigned.length && !proposal)}><Sparkles />Suggest a split</button>
          {proposal && (
            <>
              <button type="button" className={ghostBtn} onClick={() => accept(proposedIds)} disabled={pending || !proposedIds.length}><Check />Accept all</button>
              <button type="button" className={cn(ghostBtn, oneByOne && "border-[#f2b544] text-[#f2d28b]")} aria-pressed={oneByOne} onClick={() => setOneByOne((v) => !v)} disabled={pending}>Accept one slab at a time</button>
              <button type="button" className={ghostBtn} onClick={() => { setProposal(null); setWords(null); setOneByOne(false); }} disabled={pending}><X />Ignore</button>
            </>
          )}
          {undo && (
            <button type="button" className={ghostBtn} onClick={undoLast} disabled={pending}><RotateCcw />Undo last accept</button>
          )}
        </div>
        {!unassigned.length && !proposal && <p className="mt-3 text-[13px] text-[#9ba7b4]">Every slab already has someone. Change who gets a slab in your Binder.</p>}
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {summary.heirs.map((h) => {
          const mine = splitSlabs.filter((s) => assignment[s.id] === h.heirId).sort((a, b) => (b.valueCents ?? 0) - (a.valueCents ?? 0));
          return (
            <section key={h.heirId} className={cn(card, "min-w-0 p-4")} aria-label={h.name}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-semibold text-[#e6edf3]">{h.name}</h3>
                <p className="text-lg font-semibold tabular-nums text-[#f2d28b]">{moneyFromCents(h.totalCents)}</p>
              </div>
              <p className="text-[13px] text-[#9ba7b4]">{h.count} slab{h.count === 1 ? "" : "s"} · {h.sharePct}% of the total</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#1b222c]" aria-hidden>
                <div className="h-full rounded-full bg-[#f2b544]" style={{ width: `${Math.min(100, h.sharePct)}%` }} />
              </div>
              <ul className="mt-3 space-y-2">
                {mine.map((s) => (
                  <SlabRow
                    key={s.id}
                    slab={slabById.get(s.id)!}
                    locked={lockedIds.has(s.id)}
                    proposed={!lockedIds.has(s.id)}
                    heirs={heirList}
                    current={h.heirId}
                    oneByOne={oneByOne}
                    pending={pending}
                    noEstimate={!s.valueCents}
                    onMove={(to) => setProposal((p) => ({ ...(p ?? {}), [s.id]: to }))}
                    onAccept={() => accept([s.id])}
                  />
                ))}
                {!mine.length && <li className="text-[13px] text-[#7d8894]">Nothing yet.</li>}
              </ul>
            </section>
          );
        })}
      </div>

      {unassigned.length > 0 && (
        <section className={cn(card, "p-4")}>
          <h3 className="text-[15px] font-semibold text-[#e6edf3]">Not decided yet ({unassigned.length})</h3>
          <ul className="mt-2 space-y-1 text-[14px] text-[#aeb8c4]">
            {unassigned.slice(0, 50).map((s) => (
              <li key={s.id} className="flex justify-between gap-3"><span className="truncate">{s.title}</span><span className="tabular-nums">{s.valueCents ? moneyFromCents(s.valueCents) : "no estimate"}</span></li>
            ))}
          </ul>
          {unassigned.length > 50 && <p className="mt-1 text-[13px] text-[#7d8894]">and {unassigned.length - 50} more</p>}
        </section>
      )}
      <p className="text-[13px] leading-5 text-[#7d8894]">Based on estimated market value for every slab, Keep and Sell alike. Estimates, not an appraisal.</p>
    </div>
  );
}

function SlabRow({
  slab,
  locked,
  proposed,
  heirs,
  current,
  oneByOne,
  pending,
  noEstimate,
  onMove,
  onAccept,
}: {
  slab: BinderSlab;
  locked: boolean;
  proposed: boolean;
  heirs: { id: string; name: string }[];
  current: string;
  oneByOne: boolean;
  pending: boolean;
  noEstimate: boolean;
  onMove: (heirId: string) => void;
  onAccept: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <li className={cn("rounded-xl border px-3 py-2", locked ? "border-[#2a313c] bg-[#0d1117]" : "border-dashed border-[#f2b544]/50 bg-[#f2b544]/[0.04]")}>
      <button type="button" className="flex w-full min-h-11 items-center justify-between gap-2 text-left disabled:cursor-default" onClick={() => !locked && setOpen((v) => !v)} disabled={locked} aria-expanded={locked ? undefined : open}>
        <span className="min-w-0">
          <span className="block truncate text-[14px] text-[#e6edf3]">{slab.title}</span>
          <span className="block text-[12px] text-[#9ba7b4]">
            {slab.grader} {slab.grade} · {slab.vaultLabel}
            {locked ? <> · <Lock className="inline size-3" /> your choice</> : proposed ? " · suggested" : ""}
          </span>
        </span>
        <span className="shrink-0 text-[14px] tabular-nums text-[#e6edf3]">{noEstimate ? <span className="text-[12px] text-[#9ba7b4]">no estimate</span> : moneyFromCents(Math.round(slab.value * 100))}</span>
      </button>
      {!locked && open && (
        <label className="mt-2 block text-[13px] text-[#aeb8c4]">
          Give it to
          <select className="mt-1 h-11 w-full rounded-xl border border-[#2a313c] bg-[#0a0d12] px-3 text-base text-[#e6edf3]" value={current} onChange={(e) => { onMove(e.target.value); setOpen(false); }}>
            {heirs.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
      )}
      {!locked && oneByOne && (
        <button type="button" className={cn(ghostBtn, "mt-2 w-full")} onClick={onAccept} disabled={pending}><Check />Accept this one</button>
      )}
    </li>
  );
}
