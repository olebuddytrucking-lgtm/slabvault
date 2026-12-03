"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Filter, Lock, Pencil, Plus, ScrollText, Trash2, UserRound, Users } from "lucide-react";
import { LEGACY_LIMITS, LEGACY_PREVIEW_SLABS, MAX_HEIRS, SAFE_LOCATION_HINT } from "@/config/legacy";
import { addLegacyHeir, clearLegacyEntry, removeLegacyHeir, saveLegacyEntry, saveLegacyInstructions, updateLegacyHeir } from "@/app/actions/legacy";
import type { LegacyResult } from "@/lib/legacy/service";
import { useToast } from "@/components/ui/toast";
import { canEditBinder, canEditSlab } from "@/lib/legacy/access";
import type { BinderSlab } from "@/lib/legacy/load";
import type { LegacyAccessMode, LegacyDecision, LegacyEntry, LegacyHeir, LegacySettings } from "@/lib/legacy/types";
import { cn, formatUsd } from "@/lib/utils";
import { card, ghostBtn, goldBtn, PrivateChip, SecretField, Sheet, Toggle } from "@/components/legacy/ui";

type FilterKey = "all" | "unassigned" | "keep" | "sell" | "private";

const DECISION_LABEL: Record<LegacyDecision, string> = { undecided: "Not decided", keep: "Keep", sell: "Sell" };

function useBlocked() {
  const [map, setMap] = React.useState<Record<string, boolean>>({});
  const onBlocked = React.useCallback((id: string, b: boolean) => setMap((m) => (m[id] === b ? m : { ...m, [id]: b })), []);
  return { any: Object.values(map).some(Boolean), onBlocked };
}

function useRun() {
  const [pending, start] = React.useTransition();
  const toast = useToast();
  const router = useRouter();
  const run = React.useCallback(
    <T,>(fn: () => Promise<LegacyResult<T>>, success: string, after?: (d: T) => void) =>
      start(async () => {
        const res = await fn();
        if (res.ok) {
          toast("success", success);
          after?.(res.data);
          router.refresh();
        } else toast("error", res.error);
      }),
    [toast, router],
  );
  return { pending, run };
}

export function BinderView({
  slabs,
  heirs,
  entries,
  settings,
  mode,
  available,
}: {
  slabs: BinderSlab[];
  heirs: LegacyHeir[];
  entries: LegacyEntry[];
  settings: LegacySettings | null;
  mode: LegacyAccessMode;
  available: boolean;
}) {
  const [filter, setFilter] = React.useState<FilterKey>("all");
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [heirsOpen, setHeirsOpen] = React.useState(false);
  const [instrOpen, setInstrOpen] = React.useState(false);
  const entryBySlab = React.useMemo(() => new Map(entries.map((e) => [e.user_slab_id, e])), [entries]);
  const planned = React.useMemo(() => new Set(entries.map((e) => e.user_slab_id)), [entries]);
  const heirById = React.useMemo(() => new Map(heirs.map((h) => [h.id, h])), [heirs]);
  const editable = available && canEditBinder(mode);

  const shown = slabs.filter((s) => {
    const e = entryBySlab.get(s.id);
    if (filter === "unassigned") return !e?.heir_id;
    if (filter === "keep") return e?.decision === "keep";
    if (filter === "sell") return e?.decision === "sell";
    if (filter === "private") return Boolean(e?.is_private || e?.note_private);
    return true;
  });
  const editingSlab = slabs.find((s) => s.id === editing) ?? null;

  if (slabs.length === 0) {
    return (
      <section className={cn(card, "p-6 text-center")}>
        <h2 className="text-xl font-semibold text-[#e6edf3]">Add a slab to start your Legacy</h2>
        <p className="mx-auto mt-2 max-w-md text-[15px] leading-6 text-[#aeb8c4]">Your binder is built from the slabs in your vault. Add one from your portfolio, then come back to decide who it goes to.</p>
        <a href="/" className={cn(goldBtn, "mt-4")}>Go to my portfolio</a>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className={cn(card, "p-4")}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-[#9ba7b4]">Your binder</p>
            <p className="font-display text-2xl font-semibold text-[#e6edf3]">
              <span className="text-[#f2b544]">{entries.length}</span> of {slabs.length} slab{slabs.length === 1 ? "" : "s"} have a plan
            </p>
            {mode === "preview" && <p className="mt-1 text-sm text-[#9ba7b4]">Free preview: plan up to {LEGACY_PREVIEW_SLABS} slabs.</p>}
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button className={cn(ghostBtn, "flex-1 sm:flex-none")} onClick={() => setHeirsOpen(true)}><Users />People ({heirs.length})</button>
            <button className={cn(ghostBtn, "flex-1 sm:flex-none")} onClick={() => setInstrOpen(true)}><ScrollText />Start-here note</button>
          </div>
        </div>
        <div className="mt-4">
          <button className={cn(ghostBtn, "sm:hidden")} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
            <Filter />Filter{filter !== "all" ? `: ${filter}` : ""}
          </button>
          <div className={cn("mt-2 flex-wrap gap-2 sm:mt-0 sm:flex", filtersOpen ? "flex" : "hidden")}>
            {(["all", "unassigned", "keep", "sell", "private"] as FilterKey[]).map((f) => (
              <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className={cn("min-h-11 rounded-full border px-4 text-sm capitalize", filter === f ? "border-[#f2b544] bg-[#f2b544]/10 text-[#f2d28b]" : "border-[#2a313c] text-[#aeb8c4]")}>
                {f === "all" ? "All" : f}
              </button>
            ))}
          </div>
        </div>
      </section>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Slabs">
        {shown.map((s) => {
          const e = entryBySlab.get(s.id);
          const heir = e?.heir_id ? heirById.get(e.heir_id) : null;
          const can = available && canEditSlab(mode, planned, s.id);
          return (
            <li key={s.id}>
              <button
                onClick={() => setEditing(s.id)}
                className={cn(card, "flex w-full min-h-28 items-start gap-3 p-3 text-left hover:border-[#f2b544]/60 focus-visible:outline-2 focus-visible:outline-[#f2b544]")}
              >
                {s.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.imageUrl} alt="" className="h-20 w-14 shrink-0 rounded-md object-cover" />
                ) : (
                  <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-md border border-[#2a313c] bg-[#0a0d12] text-[10px] text-[#7d8894]">{s.grader} {s.grade}</div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[15px] font-medium leading-5 text-[#e6edf3]">{s.title}</p>
                  <p className="mt-0.5 text-[13px] text-[#9ba7b4]">{s.grader} {s.grade} · cert {s.cert} · {s.vaultLabel}</p>
                  <p className="mt-0.5 text-[13px] text-[#aeb8c4]">About {formatUsd(s.value, { whole: true })}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className={cn("rounded-full border px-2 py-0.5 text-xs", heir ? "border-[#f2b544]/50 text-[#f2d28b]" : "border-[#2a313c] text-[#9ba7b4]")}>
                      {heir ? `For ${heir.first_name}` : "Not decided"}
                    </span>
                    {e && e.decision !== "undecided" && <span className="rounded-full border border-[#2a313c] px-2 py-0.5 text-xs text-[#e6edf3]">{DECISION_LABEL[e.decision]}</span>}
                    {e?.is_private && <PrivateChip />}
                    {!can && !e && <span className="inline-flex items-center gap-1 rounded-full border border-[#2a313c] px-2 py-0.5 text-xs text-[#9ba7b4]"><Lock className="size-3" />Upgrade to plan</span>}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="text-center text-[15px] text-[#9ba7b4]">No slabs match this filter.</p>}

      {editingSlab && (
        <EntryEditor
          key={editingSlab.id}
          slab={editingSlab}
          entry={entryBySlab.get(editingSlab.id) ?? null}
          heirs={heirs}
          canEdit={available && canEditSlab(mode, planned, editingSlab.id)}
          mode={mode}
          onClose={() => setEditing(null)}
        />
      )}
      <HeirsSheet open={heirsOpen} onClose={() => setHeirsOpen(false)} heirs={heirs} entries={entries} editable={editable} />
      <InstructionsSheet open={instrOpen} onClose={() => setInstrOpen(false)} settings={settings} editable={editable} />
    </div>
  );
}

function EntryEditor({ slab, entry, heirs, canEdit, mode, onClose }: { slab: BinderSlab; entry: LegacyEntry | null; heirs: LegacyHeir[]; canEdit: boolean; mode: LegacyAccessMode; onClose: () => void }) {
  const [heirId, setHeirId] = React.useState<string>(entry?.heir_id ?? "");
  const [decision, setDecision] = React.useState<LegacyDecision>(entry?.decision ?? "undecided");
  const [note, setNote] = React.useState(entry?.personal_note ?? "");
  const [notePrivate, setNotePrivate] = React.useState(entry?.note_private ?? false);
  const [accountEmail, setAccountEmail] = React.useState(entry?.account_email ?? "");
  const [safe, setSafe] = React.useState(entry?.safe_location ?? "");
  const [safePrivate, setSafePrivate] = React.useState(entry?.safe_location_private ?? true);
  const [isPrivate, setIsPrivate] = React.useState(entry?.is_private ?? false);
  const [adding, setAdding] = React.useState(false);
  const blocked = useBlocked();
  const { pending, run } = useRun();
  const disabled = !canEdit || pending;

  const save = () =>
    run(
      () => saveLegacyEntry({ slabId: slab.id, heirId: heirId || null, decision, personalNote: note, notePrivate, accountEmail, safeLocation: safe, safeLocationPrivate: safePrivate, isPrivate }),
      "Saved to your binder",
      onClose,
    );

  return (
    <Sheet
      open
      onClose={onClose}
      title="Plan for this slab"
      footer={
        <div className="flex gap-2">
          <button className={cn(ghostBtn, "flex-1")} onClick={onClose}>Cancel</button>
          <button className={cn(goldBtn, "flex-1")} disabled={disabled || blocked.any} onClick={save}>{pending ? "Saving…" : "Save"}</button>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <p className="text-[15px] font-medium text-[#e6edf3]">{slab.title}</p>
          <p className="text-[13px] text-[#9ba7b4]">{slab.grader} {slab.grade} · cert {slab.cert}</p>
        </div>
        {!canEdit && (
          <p className="rounded-xl border border-[#f2b544]/40 bg-[#f2b544]/5 p-3 text-sm leading-6 text-[#f2d28b]">
            {mode === "lapsed" ? "Read-only while your plan is paused. Everything here is kept." : mode === "preview" ? `The Free plan lets you plan ${LEGACY_PREVIEW_SLABS} slabs. Upgrade to Collector Pro to plan all your slabs.` : "Saving is switched off on this site for now."}
          </p>
        )}

        <fieldset disabled={disabled} className="space-y-5">
          <div>
            <label htmlFor="heir" className="mb-1.5 block text-sm font-medium text-[#e6edf3]">1. Who gets it</label>
            <select id="heir" value={heirId} onChange={(e) => setHeirId(e.target.value)} className="h-11 w-full rounded-xl border border-[#2a313c] bg-[#0a0d12] px-3 text-base text-[#e6edf3] focus:border-[#f2b544]/70 focus:outline-none">
              <option value="">Not decided</option>
              {heirs.map((h) => <option key={h.id} value={h.id}>{h.first_name} ({h.relationship})</option>)}
            </select>
            {!adding ? (
              <button type="button" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[15px] text-[#f2b544] hover:underline" onClick={() => setAdding(true)} disabled={heirs.length >= MAX_HEIRS}><Plus className="size-4" />Add someone</button>
            ) : (
              <div className="mt-3 rounded-xl border border-[#2a313c] p-3">
                <HeirForm onDone={(h) => { setAdding(false); if (h) setHeirId(h.id); }} />
              </div>
            )}
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-[#e6edf3]">2. Keep or sell</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Keep or sell">
              {(["keep", "sell", "undecided"] as LegacyDecision[]).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={decision === d} onClick={() => setDecision(d)} className={cn("min-h-12 rounded-xl border text-[15px] font-medium", decision === d ? "border-[#f2b544] bg-[#f2b544]/15 text-[#f2d28b]" : "border-[#2a313c] text-[#aeb8c4]")}>
                  {DECISION_LABEL[d]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <SecretField id="personalNote" label="3. A personal note" value={note} onChange={setNote} max={LEGACY_LIMITS.personalNote} multiline placeholder="Dad pulled this with me in 1999." onBlocked={blocked.onBlocked} />
            <Toggle id="notePrivate" checked={notePrivate} onChange={setNotePrivate} label="Keep this note private" sub="It stays in your own guide only, never in anything shared later." />
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium text-[#e6edf3]">4. Where it is</p>
            <p className="rounded-xl border border-[#2a313c] bg-[#0a0d12] px-3 py-2.5 text-[15px] text-[#e6edf3]">{slab.vaultLabel}<span className="block text-[13px] text-[#9ba7b4]">From your vault. Change it on the slab itself.</span></p>
            <SecretField id="accountEmail" type="email" label="Account email that holds it (email only)" value={accountEmail} onChange={setAccountEmail} max={LEGACY_LIMITS.email} placeholder="dad@example.com" onBlocked={blocked.onBlocked} />
            <SecretField id="safeLocation" label="Where it is in the home safe" value={safe} onChange={setSafe} max={LEGACY_LIMITS.safeLocation} placeholder="second shelf, blue folder" hint={SAFE_LOCATION_HINT} onBlocked={blocked.onBlocked} />
            <Toggle id="safePrivate" checked={safePrivate} onChange={setSafePrivate} label="Keep the home-safe location private (recommended)" sub="Only you see it in your guide. It is never shared unless a later release allows it." />
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-[#e6edf3]">5. Private</p>
            <Toggle id="isPrivate" checked={isPrivate} onChange={setIsPrivate} label="Leave this slab out of anything shared later" sub="It still shows in your own Heir Guide, marked private." />
          </div>
        </fieldset>

        {entry && canEdit && (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 text-sm text-rose-300 hover:underline"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Clear the plan for this slab? The slab itself stays in your vault.")) run(() => clearLegacyEntry(slab.id), "Plan cleared", onClose);
            }}
          >
            <Trash2 className="size-4" />Clear this plan
          </button>
        )}
      </div>
    </Sheet>
  );
}

function HeirForm({ heir, onDone }: { heir?: LegacyHeir; onDone: (h: LegacyHeir | null) => void }) {
  const [firstName, setFirstName] = React.useState(heir?.first_name ?? "");
  const [relationship, setRelationship] = React.useState(heir?.relationship ?? "");
  const [email, setEmail] = React.useState(heir?.email ?? "");
  const blocked = useBlocked();
  const { pending, run } = useRun();
  const submit = () => {
    if (heir) run(() => updateLegacyHeir(heir.id, { firstName, relationship, email }), "Updated", () => onDone(null));
    else run(() => addLegacyHeir({ firstName, relationship, email }), `Added ${firstName.trim()}`, (h) => onDone(h));
  };
  return (
    <div className="space-y-3">
      <SecretField id={`fn-${heir?.id ?? "new"}`} label="First name" value={firstName} onChange={setFirstName} max={LEGACY_LIMITS.heirFirstName} placeholder="Maria" onBlocked={blocked.onBlocked} />
      <SecretField id={`rel-${heir?.id ?? "new"}`} label="Relationship" value={relationship} onChange={setRelationship} max={LEGACY_LIMITS.heirRelationship} placeholder="Daughter" onBlocked={blocked.onBlocked} />
      <SecretField id={`em-${heir?.id ?? "new"}`} type="email" label="Email (optional, only for you)" value={email} onChange={setEmail} max={LEGACY_LIMITS.email} placeholder="maria@example.com" hint="We never email the people on this list." onBlocked={blocked.onBlocked} />
      <div className="flex gap-2">
        <button type="button" className={cn(ghostBtn, "flex-1")} onClick={() => onDone(null)}>Cancel</button>
        <button type="button" className={cn(goldBtn, "flex-1")} disabled={pending || blocked.any || !firstName.trim() || !relationship.trim()} onClick={submit}>{heir ? "Save" : "Add"}</button>
      </div>
    </div>
  );
}

function HeirsSheet({ open, onClose, heirs, entries, editable }: { open: boolean; onClose: () => void; heirs: LegacyHeir[]; entries: LegacyEntry[]; editable: boolean }) {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const { pending, run } = useRun();
  return (
    <Sheet open={open} onClose={onClose} title="People in your Legacy">
      <p className="mb-4 text-[15px] leading-6 text-[#aeb8c4]">The family and friends your slabs can go to. First name and relationship are enough. SlabVault never emails them.</p>
      <ul className="space-y-2">
        {heirs.map((h) => {
          const count = entries.filter((e) => e.heir_id === h.id).length;
          return (
            <li key={h.id} className={cn(card, "p-3")}>
              {editingId === h.id ? (
                <HeirForm heir={h} onDone={() => setEditingId(null)} />
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <UserRound className="size-5 text-[#f2b544]" />
                    <div>
                      <p className="text-[15px] font-medium text-[#e6edf3]">{h.first_name}</p>
                      <p className="text-[13px] text-[#9ba7b4]">{h.relationship} · {count} slab{count === 1 ? "" : "s"}</p>
                    </div>
                  </div>
                  {editable && (
                    <div className="flex">
                      <button aria-label={`Edit ${h.first_name}`} className="inline-flex size-11 items-center justify-center rounded-xl text-[#aeb8c4] hover:bg-[#161b22]" onClick={() => setEditingId(h.id)}><Pencil className="size-4" /></button>
                      <button
                        aria-label={`Remove ${h.first_name}`}
                        disabled={pending}
                        className="inline-flex size-11 items-center justify-center rounded-xl text-rose-300 hover:bg-[#161b22]"
                        onClick={() => {
                          const msg = count > 0 ? `Remove ${h.first_name}? ${count} slab${count === 1 ? "" : "s"} will go back to "Not decided". Their notes stay.` : `Remove ${h.first_name}?`;
                          if (window.confirm(msg)) run(() => removeLegacyHeir(h.id), `Removed ${h.first_name}`);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {heirs.length === 0 && !adding && <p className="text-[15px] text-[#9ba7b4]">No one added yet.</p>}
      {editable && (adding ? (
        <div className={cn(card, "mt-3 p-3")}><HeirForm onDone={() => setAdding(false)} /></div>
      ) : (
        <button className={cn(goldBtn, "mt-4 w-full")} onClick={() => setAdding(true)} disabled={heirs.length >= MAX_HEIRS}><Plus />Add someone</button>
      ))}
    </Sheet>
  );
}

function InstructionsSheet({ open, onClose, settings, editable }: { open: boolean; onClose: () => void; settings: LegacySettings | null; editable: boolean }) {
  const [instr, setInstr] = React.useState(settings?.family_instructions ?? "");
  const [name, setName] = React.useState(settings?.attorney_name ?? "");
  const [contact, setContact] = React.useState(settings?.attorney_contact ?? "");
  const blocked = useBlocked();
  const { pending, run } = useRun();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="If you're my family, start here"
      footer={
        <div className="flex gap-2">
          <button className={cn(ghostBtn, "flex-1")} onClick={onClose}>Cancel</button>
          <button className={cn(goldBtn, "flex-1")} disabled={!editable || pending || blocked.any} onClick={() => run(() => saveLegacyInstructions({ familyInstructions: instr, attorneyName: name, attorneyContact: contact }), "Saved", onClose)}>{pending ? "Saving…" : "Save"}</button>
        </div>
      }
    >
      <fieldset disabled={!editable} className="space-y-5">
        <SecretField id="familyInstructions" label="A note for your family" value={instr} onChange={setInstr} max={LEGACY_LIMITS.familyInstructions} multiline rows={8} placeholder="Start with the blue binder in my desk. Call Mike at the card shop before selling anything big." onBlocked={blocked.onBlocked} />
        <div className="space-y-3">
          <p className="text-sm font-medium text-[#e6edf3]">Preferred estate attorney or executor (optional)</p>
          <SecretField id="attorneyName" label="Name" value={name} onChange={setName} max={LEGACY_LIMITS.attorneyName} placeholder="Jane Smith" onBlocked={blocked.onBlocked} />
          <SecretField id="attorneyContact" label="Phone or email" value={contact} onChange={setContact} max={LEGACY_LIMITS.attorneyContact} placeholder="602-555-0199" onBlocked={blocked.onBlocked} />
        </div>
      </fieldset>
    </Sheet>
  );
}
