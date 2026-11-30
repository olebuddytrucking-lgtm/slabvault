"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownWideNarrow, Check, Loader2, Play, Plus, Trash2 } from "lucide-react";
import { addAllToGrade } from "@/app/actions/grade-check";
import { CameraCapture } from "@/components/grade-check/CameraCapture";
import { shotFromCanvas } from "@/components/grade-check/CheckFlow";
import { toNum } from "@/components/grade-check/PriceFields";
import { GcButton, GcCard, money, VerdictChip } from "@/components/grade-check/ui";
import { GRADE_CHECK } from "@/config/grade-check";
import { analyzeCard } from "@/lib/grading/client-api";
import { rangeLabelOf } from "@/lib/grading/combine";
import type { CardHandles } from "@/lib/grading/centering";
import type { GradeCheck, UserGradeSettings } from "@/types/database";

interface Item {
  key: string;
  dataUrl: string;
  handles: CardHandles;
  name: string;
  raw: string;
  g10: string;
  g9: string;
  g8: string;
  state: "queued" | "running" | "done" | "failed";
  message?: string;
  check?: GradeCheck;
}

type Sort = "gain" | "grade" | "name";

const input = "min-h-12 w-full rounded-xl border border-gc-border bg-gc-bg px-3 text-[15px] text-gc-text focus:border-gc-gold focus:outline-none";

/** Batch mode (Pro): snap up to 20 cards, run them one at a time, sort by best gain. */
export function BatchFlow({ settings }: { settings: UserGradeSettings }) {
  const d = settings.graded_value_defaults;
  const [phase, setPhase] = useState<"snap" | "prices" | "run">("snap");
  const [items, setItems] = useState<Item[]>([]);
  const [sort, setSort] = useState<Sort>("gain");
  const [added, setAdded] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const full = items.length >= GRADE_CHECK.batchMax;

  function add(c: HTMLCanvasElement) {
    const s = shotFromCanvas(c);
    setItems((xs) => (xs.length >= GRADE_CHECK.batchMax ? xs : [...xs, { key: crypto.randomUUID(), dataUrl: s.dataUrl, handles: s.handles, name: `Card ${xs.length + 1}`, raw: "", g10: d["10"] ? String(d["10"]) : "", g9: d["9"] ? String(d["9"]) : "", g8: d["8"] ? String(d["8"]) : "", state: "queued" }]));
  }
  const update = (key: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function runAll() {
    setPhase("run");
    for (const it of items) {
      if (it.state === "done") continue;
      update(it.key, { state: "running", message: undefined });
      const graded: Record<string, number> = {};
      if (toNum(it.g10)) graded["10"] = toNum(it.g10);
      if (toNum(it.g9)) graded["9"] = toNum(it.g9);
      if (toNum(it.g8)) graded["8"] = toNum(it.g8);
      const r = await analyzeCard({ front: { image: it.dataUrl, handles: it.handles }, back: null, card: { name: it.name, year: null, setName: null, cardNumber: null }, rawValue: toNum(it.raw), gradedValues: graded, fee: settings.default_fee, shipping: settings.default_shipping });
      if (r.ok) update(it.key, { state: "done", check: r.check });
      else {
        update(it.key, { state: "failed", message: r.message });
        if (r.code === "WARMING_UP" || r.code === "QUOTA") break;
      }
    }
  }

  const done = items.filter((i) => i.state === "done").length;
  const sorted = useMemo(() => {
    const xs = [...items];
    if (sort === "gain") xs.sort((a, b) => (b.check?.gain ?? -1e9) - (a.check?.gain ?? -1e9));
    if (sort === "grade") xs.sort((a, b) => (b.check?.grade_distribution[0]?.grade ?? 0) - (a.check?.grade_distribution[0]?.grade ?? 0));
    if (sort === "name") xs.sort((a, b) => a.name.localeCompare(b.name));
    return xs;
  }, [items, sort]);
  const gradeIt = items.filter((i) => i.check?.verdict === "grade_it" && i.check.id !== "preview").map((i) => i.check!.id);

  if (phase === "snap")
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold">Batch a stack</h1>
          <span className="tabular rounded-full border border-gc-border px-3 py-1 text-sm text-gc-muted">{items.length} / {GRADE_CHECK.batchMax}</span>
        </div>
        <p className="text-sm text-gc-muted">Snap the front of each card, one after another. Edges are placed automatically. (Batch skips the back photo, so results are a little less certain.)</p>
        {!full ? <CameraCapture key={items.length} stepLabel="1 · Front" onImage={add} /> : <p className="rounded-xl border border-gc-gold/40 p-3 text-gc-gold">That&apos;s the {GRADE_CHECK.batchMax}-card limit for one stack.</p>}
        {items.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Captured cards">
            {items.map((it) => (
              // eslint-disable-next-line @next/next/no-img-element
              <li key={it.key}><img src={it.dataUrl} alt={it.name} className="h-20 w-14 rounded-md border border-gc-border object-cover" /></li>
            ))}
          </ul>
        )}
        <GcButton className="w-full" disabled={!items.length} onClick={() => setPhase("prices")}><Check />Done snapping ({items.length})</GcButton>
      </div>
    );

  if (phase === "prices")
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-bold">Prices for each card</h1>
        <p className="text-sm text-gc-muted">Raw value plus any graded prices you know. Fee {money(settings.default_fee)} and shipping {money(settings.default_shipping)} come from your settings.</p>
        {items.map((it, n) => (
          <GcCard key={it.key} className="space-y-3">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.dataUrl} alt="" className="h-16 w-11 rounded-md border border-gc-border object-cover" />
              <label className="sr-only" htmlFor={`bn-${it.key}`}>Card {n + 1} name</label>
              <input id={`bn-${it.key}`} className={input} value={it.name} onChange={(e) => update(it.key, { name: e.target.value })} />
              <button type="button" aria-label={`Remove ${it.name}`} className="grid size-12 shrink-0 place-items-center rounded-xl text-gc-muted hover:text-gc-red" onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}><Trash2 className="size-5" /></button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(["raw", "g10", "g9", "g8"] as const).map((k) => (
                <div key={k}>
                  <label htmlFor={`${k}-${it.key}`} className="block text-xs text-gc-muted">{k === "raw" ? "Raw $" : `PSA ${k.slice(1)} $`}</label>
                  <input id={`${k}-${it.key}`} className={input} inputMode="decimal" value={it[k]} onChange={(e) => update(it.key, { [k]: e.target.value })} />
                </div>
              ))}
            </div>
          </GcCard>
        ))}
        <div className="grid grid-cols-2 gap-3">
          <GcButton variant="secondary" onClick={() => setPhase("snap")} disabled={full}><Plus />Add more</GcButton>
          <GcButton onClick={() => void runAll()} disabled={!items.length}><Play />Check all {items.length}</GcButton>
        </div>
      </div>
    );

  const running = items.some((i) => i.state === "running");
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-bold">Batch results</h1>
      <div aria-live="polite">
        <div className="flex justify-between text-sm text-gc-muted"><span>{running ? "Checking…" : "Finished"}</span><span className="tabular">{done} / {items.length}</span></div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-gc-card" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
          <div className="h-full rounded-full bg-gc-gold transition-[width] duration-500" style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <ArrowDownWideNarrow className="size-5 text-gc-muted" aria-hidden />
        <label htmlFor="batch-sort" className="text-sm text-gc-muted">Sort by</label>
        <select id="batch-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="min-h-12 rounded-xl border border-gc-border bg-gc-card px-3 text-sm">
          <option value="gain">Best gain first</option>
          <option value="grade">Highest grade</option>
          <option value="name">Name</option>
        </select>
      </div>
      <ul className="space-y-2">
        {sorted.map((it) => (
          <li key={it.key}>
            <GcCard className="flex items-center gap-3 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.dataUrl} alt="" className="h-14 w-10 rounded-md border border-gc-border object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{it.check && it.check.id !== "preview" ? <Link className="hover:underline" href={`/grade-check/${it.check.id}`}>{it.name}</Link> : it.name}</p>
                <p className="tabular text-sm text-gc-muted">
                  {it.state === "done" && it.check ? `${rangeLabelOf(it.check.grade_distribution)} · ${money(it.check.gain, true)}` : it.state === "running" ? "Checking…" : it.state === "failed" ? it.message : "Waiting"}
                </p>
              </div>
              {it.state === "running" ? <Loader2 className="size-5 animate-spin text-gc-gold" aria-label="Checking" /> : <VerdictChip verdict={it.check?.verdict ?? null} />}
            </GcCard>
          </li>
        ))}
      </ul>
      {added && <p role="status" className="text-sm text-gc-green">{added}</p>}
      <GcButton
        className="w-full"
        disabled={running || !gradeIt.length || adding}
        onClick={async () => {
          setAdding(true);
          const r = await addAllToGrade(gradeIt);
          setAdding(false);
          setAdded(r.ok ? `Added ${r.data.count} card${r.data.count === 1 ? "" : "s"} to your 'To grade' list.` : r.error);
        }}
      >
        {adding ? <Loader2 className="animate-spin" /> : <Plus />}Add all &apos;Grade it&apos; cards to vault ({gradeIt.length})
      </GcButton>
      {items.some((i) => i.state === "failed") && !running && <GcButton variant="secondary" className="w-full" onClick={() => void runAll()}>Retry failed cards</GcButton>}
    </div>
  );
}
