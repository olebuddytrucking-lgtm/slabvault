"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Loader2, PencilLine, Plus, ScanBarcode, Search } from "lucide-react";
import { addCertEntrySlab, lookupCertEntryAction, type CertEntryDetails } from "@/app/actions/cert-entry";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { CategoryBadge, GradeBadge, SlabThumb } from "@/components/dashboard/shared";
import { useAction } from "@/components/dashboard/use-action";
import { CERT_RULES, isGrader, parseCertInput } from "@/lib/cert-parse";
import type { CertEntryResult } from "@/lib/services/cert-lookup";
import { verifyLink } from "@/lib/certs/verify";
import { ScanSheet } from "@/components/pricing/ScanSheet";
import { GRADERS, type Grader, type VaultCode } from "@/types/database";

/** 48px touch targets on everything tappable in this panel. */
const TAP = "h-12 min-h-12 text-base sm:text-sm";

interface DetailsForm {
  subjectName: string;
  category: "sports" | "tcg";
  sportOrGame: string;
  year: string;
  brandSet: string;
  cardNumber: string;
  variant: string;
  grade: string;
}

const EMPTY: DetailsForm = { subjectName: "", category: "sports", sportOrGame: "Basketball", year: "", brandSet: "", cardNumber: "", variant: "", grade: "10" };

function formFromResult(r: CertEntryResult): DetailsForm {
  if (r.status !== "found") return EMPTY;
  const s = r.lookup.spec;
  return {
    subjectName: s.subject_name,
    category: s.category,
    sportOrGame: s.sport_or_game,
    year: s.year ? String(s.year) : "",
    brandSet: s.brand_set,
    cardNumber: s.card_number,
    variant: s.variant === "Base" ? "" : s.variant,
    grade: String(s.grade),
  };
}

function SourceLabel({ source }: { source: string }) {
  if (source === "psa_api") return <Badge variant="gain">Verified with PSA</Badge>;
  if (source === "cache") return <Badge variant="info">Matched on SlabVault</Badge>;
  if (source === "mock") return <Badge variant="vault">Demo data</Badge>;
  return <Badge variant="info">Entered by you</Badge>;
}

export function CertEntryPanel({
  vault,
  vaultField,
  vaultBlocked,
  atSlabCap,
  onDone,
  onCancel,
}: {
  vault: VaultCode;
  vaultField: React.ReactNode;
  vaultBlocked: boolean;
  atSlabCap: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [grader, setGrader] = useState<Grader>("PSA");
  const [raw, setRaw] = useState("");
  const [result, setResult] = useState<CertEntryResult | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<DetailsForm>(EMPTY);
  const [cost, setCost] = useState("");
  const [myValue, setMyValue] = useState("");
  const [acquired, setAcquired] = useState("");
  const [notes, setNotes] = useState("");
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const lookup = useAction();
  const save = useAction();

  const parsed = raw.trim() ? parseCertInput(raw, grader) : null;
  const effectiveGrader: Grader = parsed?.ok ? parsed.grader : grader;
  const certNumber = result ? (result.status === "found" ? result.lookup.certNumber : result.certNumber) : "";
  const showForm = result != null && (result.status === "partial" || editing);
  const detailsValid = form.subjectName.trim().length > 0 && form.sportOrGame.trim().length > 0;
  const set = (k: keyof DetailsForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const doLookup = (override?: { input: string; grader: Grader }) => {
    setInlineError(null);
    const input = override?.input ?? raw;
    const g = override?.grader ?? grader;
    const p = override ? parseCertInput(input, g) : parsed;
    if (p && !p.ok) {
      setInlineError(p.error);
      return;
    }
    if (p?.ok && p.graderDetected && p.grader !== g) setGrader(p.grader);
    lookup.run(() => lookupCertEntryAction({ input, grader: g }), {
      refresh: false,
      onSuccess: (r) => {
        setResult(r);
        setEditing(false);
        setForm(formFromResult(r));
      },
      onError: (e) => setInlineError(e),
    });
  };

  const doSave = () => {
    if (!result) return;
    const details: CertEntryDetails | undefined = showForm
      ? {
          subjectName: form.subjectName,
          category: form.category,
          sportOrGame: form.sportOrGame,
          year: form.year === "" ? undefined : Number(form.year),
          brandSet: form.brandSet || undefined,
          cardNumber: form.cardNumber || undefined,
          variant: form.variant || undefined,
          grade: Number(form.grade),
        }
      : undefined;
    save.run(
      () =>
        addCertEntrySlab({
          grader: result.status === "found" ? result.lookup.grader : result.grader,
          certNumber,
          details,
          vaultLocation: vault,
          costBasis: cost === "" ? undefined : Number(cost),
          myValue: myValue === "" ? undefined : Number(myValue),
          acquiredDate: acquired || undefined,
          notes: notes || undefined,
        }),
      { success: (d) => `Added ${d.title} to your vault`, onSuccess: onDone },
    );
  };

  const rule = CERT_RULES[grader];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[7rem_1fr] gap-2 sm:grid-cols-[8rem_1fr_auto]">
        <div>
          <Label htmlFor="ce-grader">Grader</Label>
          <Select
            id="ce-grader"
            className={TAP}
            value={grader}
            onChange={(e) => {
              if (isGrader(e.target.value)) setGrader(e.target.value);
              setResult(null);
              setInlineError(null);
            }}
          >
            {GRADERS.map((g) => <option key={g} value={g}>{g}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="ce-cert">Cert number</Label>
          <Input
            id="ce-cert"
            className={TAP}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={200}
            placeholder={`e.g. ${rule.example}`}
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setResult(null);
              setInlineError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && raw.trim() && doLookup()}
            aria-describedby="ce-help"
          />
        </div>
        <div className="col-span-2 flex items-end sm:col-span-1">
          <Button className={`${TAP} w-full sm:w-auto`} variant="secondary" onClick={() => doLookup()} disabled={!raw.trim() || lookup.pending}>
            {lookup.pending ? <Loader2 className="animate-spin" /> : <Search />}Look up
          </Button>
        </div>
      </div>
      <p id="ce-help" className="-mt-2 text-[11px] text-slate-500">
        Type or paste the number on the slab label, or scan it. You can also paste &quot;PSA 12345678&quot; or a grader&apos;s cert page link.
        {parsed?.ok && parsed.graderDetected && parsed.grader !== grader && <span className="text-emerald-400"> Detected {parsed.grader}.</span>}
      </p>
      <Button type="button" variant="secondary" className={`${TAP} w-full`} onClick={() => setScanOpen(true)}>
        <ScanBarcode />Scan slab
      </Button>
      {inlineError && <p role="alert" className="text-xs text-rose-400">{inlineError}</p>}
      {result && certNumber && (() => {
        const vl = verifyLink(effectiveGrader, certNumber);
        return (
          <a href={vl.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1 text-xs text-sky-400 hover:underline">
            {vl.label}{vl.deepLink ? "" : ` (type ${certNumber} there)`} <ExternalLink className="size-3" />
          </a>
        );
      })()}

      {result?.duplicate && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          <Copy className="mt-0.5 size-4 shrink-0" />
          <span>
            {effectiveGrader} cert {certNumber} is already in your vault as <strong>{result.duplicate.title}</strong>. Each slab can only be added once.
          </span>
        </div>
      )}

      {result?.status === "found" && !result.duplicate && (
        <div className="animate-pop-in flex gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
          <SlabThumb src={result.lookup.frontImageUrl} alt={result.lookup.title} className="h-24 w-16" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium text-slate-100">{editing ? "Edit the details below" : result.lookup.title}</p>
            <div className="flex flex-wrap gap-1">
              <GradeBadge spec={result.lookup.spec} />
              <CategoryBadge spec={result.lookup.spec} />
              <SourceLabel source={result.lookup.source} />
            </div>
            <p className="text-xs text-slate-400">Cert {result.lookup.grader} {result.lookup.certNumber}{result.lookup.autographGrade ? ` · Auto ${result.lookup.autographGrade}` : ""}</p>
            {result.sameCardOwned > 0 && (
              <p className="text-xs text-amber-300">You already own {result.sameCardOwned} other slab{result.sameCardOwned === 1 ? "" : "s"} of this same card (different cert), so this one is fine to add.</p>
            )}
            {!editing && (
              <Button variant="ghost" className="h-12 min-h-12 px-3" onClick={() => setEditing(true)}>
                <PencilLine />Details wrong? Edit
              </Button>
            )}
          </div>
          {!editing && <CheckCircle2 className="size-5 shrink-0 text-emerald-400" aria-label="Details found" />}
        </div>
      )}

      {result?.status === "partial" && !result.duplicate && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" />
          <span>
            {result.reason} We&apos;ve filled in <strong>{result.grader} cert {result.certNumber}</strong> for you.
          </span>
        </div>
      )}

      {showForm && !result?.duplicate && (
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Label htmlFor="ce-subject">Player or character *</Label>
            <Input id="ce-subject" className={TAP} required maxLength={80} placeholder="e.g. Victor Wembanyama" value={form.subjectName} onChange={set("subjectName")} />
          </div>
          <div>
            <Label htmlFor="ce-grade">Grade</Label>
            <Select id="ce-grade" className={TAP} value={form.grade} onChange={set("grade")}>
              {Array.from({ length: 20 }, (_, i) => (10 - i * 0.5).toString()).map((g) => <option key={g} value={g}>{g}</option>)}
              <option value="0">Authentic</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="ce-year">Year</Label>
            <Input id="ce-year" className={TAP} type="number" min="1900" max="2100" inputMode="numeric" value={form.year} onChange={set("year")} placeholder="2023" />
          </div>
          <div>
            <Label htmlFor="ce-cat">Type</Label>
            <Select
              id="ce-cat"
              className={TAP}
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value === "tcg" ? "tcg" : "sports", sportOrGame: e.target.value === "tcg" ? "Pokemon" : "Basketball" }))}
            >
              <option value="sports">Sports</option>
              <option value="tcg">Trading card game</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="ce-sport">{form.category === "tcg" ? "Game" : "Sport"}</Label>
            <Input id="ce-sport" className={TAP} maxLength={40} value={form.sportOrGame} onChange={set("sportOrGame")} />
          </div>
          <div>
            <Label htmlFor="ce-set">Set</Label>
            <Input id="ce-set" className={TAP} maxLength={80} value={form.brandSet} onChange={set("brandSet")} placeholder="Panini Prizm" />
          </div>
          <div>
            <Label htmlFor="ce-num">Card #</Label>
            <Input id="ce-num" className={TAP} maxLength={20} value={form.cardNumber} onChange={set("cardNumber")} placeholder="136" />
          </div>
          <div className="col-span-2">
            <Label htmlFor="ce-var">Variant / parallel</Label>
            <Input id="ce-var" className={TAP} maxLength={60} value={form.variant} onChange={set("variant")} placeholder="Silver (leave blank for Base)" />
          </div>
        </div>
      )}

      {result && !result.duplicate && (
        <div className="grid grid-cols-2 gap-3">
          <div className="[&_select]:h-12">{vaultField}</div>
          <div>
            <Label htmlFor="ce-cost">What you paid ($, optional)</Label>
            <Input id="ce-cost" className={TAP} type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ce-value">My value ($, optional)</Label>
            <Input id="ce-value" className={TAP} type="number" min="0" step="0.01" inputMode="decimal" placeholder="What it's worth" value={myValue} onChange={(e) => setMyValue(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ce-acq">Acquired (optional)</Label>
            <Input id="ce-acq" className={TAP} type="date" value={acquired} onChange={(e) => setAcquired(e.target.value)} />
          </div>
          <div className="col-span-2">
            <Label htmlFor="ce-notes">Notes</Label>
            <Input id="ce-notes" className={TAP} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pulled from…" />
          </div>
        </div>
      )}

      <ScanSheet
        open={scanOpen}
        defaultGrader={grader}
        onClose={() => setScanOpen(false)}
        onConfirmed={(scanned, g) => {
          setScanOpen(false);
          setGrader(g);
          setRaw(scanned);
          setResult(null);
          doLookup({ input: scanned, grader: g });
        }}
      />

      <div className="flex justify-end gap-2">
        <Button variant="ghost" className={TAP} onClick={onCancel}>Cancel</Button>
        <Button
          className={TAP}
          onClick={doSave}
          disabled={!result || Boolean(result.duplicate) || (showForm && !detailsValid) || save.pending || vaultBlocked || atSlabCap}
        >
          {save.pending ? <Loader2 className="animate-spin" /> : <Plus />}
          {result?.status === "found" && !editing ? "Confirm & add" : "Add to vault"}
        </Button>
      </div>
    </div>
  );
}
