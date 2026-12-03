"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Layers, Loader2, Lock, PencilLine, Plus, Search, Upload } from "lucide-react";
import { addManualSlab, addSingleSlab, bulkImportSlabs, importCsvSlabs, lookupCerts } from "@/app/actions/slabs";
import { analyzeCsv, CSV_MAX_BYTES, CSV_TEMPLATE, type CsvRowResult } from "@/lib/csv-import";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { CategoryBadge, GradeBadge, SlabThumb } from "@/components/dashboard/shared";
import { useAction } from "@/components/dashboard/use-action";
import { useTwa } from "@/components/twa-provider";
import { CertEntryPanel } from "@/components/dashboard/CertEntryPanel";
import { LocationPicker } from "@/components/dashboard/LocationPicker";
import { BULK_IMPORT_MAX } from "@/lib/constants";
import { CUSTODY_LABELS, fallbackVaultLocation, locationKeyLoose, type CustodyInput } from "@/lib/custody";
import { GRADERS, type CertLookupResult, type TierLimits } from "@/types/database";

import { VALUE_SOURCE_SENTENCE } from "@/lib/value-source";

type Mode = "cert" | "single" | "manual" | "csv" | "bulk";

function parseCerts(raw: string) {
  return [...new Set(raw.split(/[\s,;|]+/).map((t) => t.replace(/[^0-9]/g, "")).filter((t) => t.length > 0))];
}

function SourceBadge({ source }: { source: CertLookupResult["source"] }) {
  if (source === "psa_api") return <Badge variant="gain">Verified · PSA API</Badge>;
  if (source === "cache") return <Badge variant="info">Cached (0 API calls)</Badge>;
  if (source === "manual") return <Badge variant="info">Entered by you</Badge>;
  return <Badge variant="vault">Mock data (no PSA key)</Badge>;
}

export function AddSlabModal({
  open,
  onClose,
  limits,
  usedVaults,
  slabCount,
  onUpgrade,
}: {
  open: boolean;
  onClose: () => void;
  limits: TierLimits;
  usedVaults: string[];
  slabCount: number;
  onUpgrade: () => void;
}) {
  const twa = useTwa();
  const [mode, setMode] = useState<Mode>("cert");
  const [cert, setCert] = useState("");
  const initialPlatform = usedVaults[0] && usedVaults[0] in CUSTODY_LABELS ? (usedVaults[0] as CustodyInput["platform"]) : "psa_vault";
  const [custody, setCustody] = useState<CustodyInput>({ platform: initialPlatform });
  const [cost, setCost] = useState("");
  const [acquired, setAcquired] = useState("");
  const [notes, setNotes] = useState("");
  const [preview, setPreview] = useState<CertLookupResult | null>(null);
  const [bulkRaw, setBulkRaw] = useState("");
  const [bulkPreview, setBulkPreview] = useState<{ results: CertLookupResult[]; errors: { cert: string; error: string }[] } | null>(null);
  const [bulkReport, setBulkReport] = useState<{ imported: number; skipped: { cert: string; reason: string }[] } | null>(null);
  const [quota, setQuota] = useState<number | null>(null);
  const emptyManual = { certNumber: "", grader: "PSA", category: "sports", sportOrGame: "Basketball", subjectName: "", year: "", brandSet: "", cardNumber: "", variant: "", grade: "10", myValue: "" };
  const [csvText, setCsvText] = useState<string | null>(null);
  const [csvName, setCsvName] = useState("");
  const [csvErr, setCsvErr] = useState<string | null>(null);
  const [csvReport, setCsvReport] = useState<{ imported: number; skipped: { line: number; reason: string }[] } | null>(null);
  const csv = useMemo(() => (csvText ? analyzeCsv(csvText) : null), [csvText]);
  const csvValid = csv ? csv.rows.filter((r) => r.ok).length : 0;
  const [manual, setManual] = useState(emptyManual);
  const setM = (k: keyof typeof emptyManual) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setManual((m) => ({ ...m, [k]: e.target.value }));
  const lookup = useAction();
  const save = useAction();

  const bulkCerts = useMemo(() => parseCerts(bulkRaw), [bulkRaw]);
  const currentKey = locationKeyLoose(custody);
  const vaultBlocked = !usedVaults.includes(currentKey) && new Set([...usedVaults, currentKey]).size > limits.maxVaults;
  const atSlabCap = slabCount >= limits.maxSlabs;

  const reset = () => {
    setCert("");
    setCost("");
    setAcquired("");
    setNotes("");
    setPreview(null);
    setBulkRaw("");
    setBulkPreview(null);
    setBulkReport(null);
    setManual(emptyManual);
    setCsvText(null);
    setCsvName("");
    setCsvErr(null);
    setCsvReport(null);
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "slabvault-import-template.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onCsvFile = async (file: File | undefined) => {
    setCsvErr(null);
    setCsvReport(null);
    if (!file) return;
    if (file.size > CSV_MAX_BYTES) {
      setCsvErr("That file is over 1 MB. Split it into smaller files.");
      return;
    }
    setCsvName(file.name);
    setCsvText(await file.text());
  };

  const doCsvImport = () =>
    save.run(() => importCsvSlabs({ csv: csvText ?? "", defaultVault: custody.platform }), {
      success: (d) => `Imported ${d.imported} slab${d.imported === 1 ? "" : "s"}`,
      onSuccess: (d) => {
        setCsvReport(d);
        if (d.skipped.length === 0) close();
      },
    });
  const close = () => {
    reset();
    onClose();
  };

  const doLookup = () =>
    lookup.run(() => lookupCerts({ certNumbers: [cert] }), {
      refresh: false,
      onSuccess: (d) => {
        setQuota(d.psaCallsRemaining);
        if (d.results[0]) setPreview(d.results[0]);
        else setPreview(null);
        if (d.errors[0]) throw new Error(d.errors[0].error);
      },
    });

  const doSave = () =>
    save.run(
      () => addSingleSlab({ certNumber: cert, platform: custody.platform, customName: custody.customName ?? undefined, underlyingVaultCode: custody.underlyingVaultCode, vaultLocation: fallbackVaultLocation(custody), costBasis: cost === "" ? undefined : Number(cost), acquiredDate: acquired || undefined, notes: notes || undefined }),
      { success: (d) => `Added ${d.title}`, onSuccess: close },
    );

  const doManualSave = () =>
    save.run(
      () =>
        addManualSlab({
          certNumber: manual.certNumber || undefined,
          grader: manual.grader as (typeof GRADERS)[number],
          category: manual.category as "sports" | "tcg",
          sportOrGame: manual.sportOrGame,
          subjectName: manual.subjectName,
          year: manual.year === "" ? undefined : Number(manual.year),
          brandSet: manual.brandSet || undefined,
          cardNumber: manual.cardNumber || undefined,
          variant: manual.variant || undefined,
          grade: Number(manual.grade),
          myValue: manual.myValue === "" ? undefined : Number(manual.myValue),
          platform: custody.platform, customName: custody.customName ?? undefined, underlyingVaultCode: custody.underlyingVaultCode, vaultLocation: fallbackVaultLocation(custody),
          costBasis: cost === "" ? undefined : Number(cost),
          acquiredDate: acquired || undefined,
          notes: notes || undefined,
        }),
      { success: (d) => `Added ${d.title}`, onSuccess: close },
    );

  const doBulkPreview = () =>
    lookup.run(() => lookupCerts({ certNumbers: bulkCerts.slice(0, BULK_IMPORT_MAX) }), {
      refresh: false,
      onSuccess: (d) => {
        setQuota(d.psaCallsRemaining);
        setBulkPreview({ results: d.results, errors: d.errors });
      },
    });

  const doBulkImport = () =>
    save.run(() => bulkImportSlabs({ rawCerts: bulkRaw, platform: custody.platform, customName: custody.customName ?? undefined, underlyingVaultCode: custody.underlyingVaultCode, vaultLocation: fallbackVaultLocation(custody), defaultCostBasis: cost === "" ? undefined : Number(cost) }), {
      success: (d) => `Imported ${d.imported.length} slab${d.imported.length === 1 ? "" : "s"}`,
      onSuccess: (d) => {
        setBulkReport({ imported: d.imported.length, skipped: d.skipped });
        setBulkPreview(null);
        if (d.skipped.length === 0) close();
      },
    });

  const vaultField = (
    <LocationPicker
      value={custody}
      onChange={setCustody}
      usedKeys={usedVaults}
      maxVaults={limits.maxVaults}
      lockedSuffix={twa ? " (unavailable)" : " (Pro)"}
    />
  );

  return (
    <Dialog open={open} onClose={close} title="Add slabs" description="Type a cert number from any PSA, BGS, SGC or CGC slab, or enter one by hand.">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Tabs<Mode>
            value={mode}
            onChange={setMode}
            size="sm"
            items={[
              { value: "cert", label: <><Search className="size-3.5" />Cert number</> },
              { value: "manual", label: <><PencilLine className="size-3.5" />Manual entry</> },
              { value: "csv", label: <><FileSpreadsheet className="size-3.5" />Spreadsheet</> },
              { value: "bulk", label: <><Layers className="size-3.5" />Bulk paste{!limits.bulkImport && <Lock className="size-3 text-amber-400" />}</> },
            ]}
          />
          {quota != null && <span className="text-[11px] text-slate-500">PSA calls left today: {quota}</span>}
        </div>

        {atSlabCap && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <span>{twa ? `You've reached the ${limits.maxSlabs}-slab limit on this account.` : `You've reached the ${limits.maxSlabs}-slab limit on the Free plan.`}</span>
            {!twa && <Button size="sm" variant="amber" onClick={onUpgrade}>Upgrade</Button>}
          </div>
        )}

        {mode === "cert" ? (
          <CertEntryPanel vault={fallbackVaultLocation(custody)} vaultField={vaultField} vaultBlocked={vaultBlocked} atSlabCap={atSlabCap} onDone={close} onCancel={close} />
        ) : mode === "csv" ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
              <p>Upload a CSV (export from Excel or Google Sheets). Up to 500 rows. Any grader. Required: grader, grade, card_name.</p>
              <Button size="sm" variant="secondary" onClick={downloadTemplate}><Download />Template</Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="csv-file">CSV file</Label>
                <label htmlFor="csv-file" className="flex h-9 cursor-pointer items-center gap-2 truncate rounded-lg border border-dashed border-slate-700 px-3 text-sm text-slate-300 hover:border-emerald-500/60">
                  <Upload className="size-4 shrink-0" />{csvName || "Choose file…"}
                </label>
                <input id="csv-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onCsvFile(e.target.files?.[0])} />
              </div>
              <div>
                {vaultField}
                <p className="mt-1 text-[11px] text-slate-500">Used for rows with no vault column.</p>
              </div>
            </div>
            {csvErr && <p className="text-xs text-rose-400">{csvErr}</p>}
            {csv && csv.headerMissing.length > 0 && (
              <p className="text-xs text-rose-400">Missing column(s): {csv.headerMissing.join(", ")}. Download the template to see the format.</p>
            )}
            {csv && csv.headerMissing.length === 0 && (
              <div className="space-y-2">
                <p className="text-xs text-slate-300">
                  <span className="text-emerald-400">{csvValid} ready</span>
                  {csv.rows.length - csvValid > 0 && <span className="text-rose-400"> · {csv.rows.length - csvValid} with problems (will be skipped)</span>}
                  {csv.tooMany && <span className="text-amber-300"> · only the first 500 rows are read</span>}
                  {!atSlabCap && csvValid > limits.maxSlabs - slabCount && <span className="text-amber-300"> · your plan has room for {Math.max(0, limits.maxSlabs - slabCount)} more</span>}
                </p>
                <div className="max-h-56 overflow-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-900 text-slate-400">
                      <tr><th className="p-1.5">Row</th><th className="p-1.5">Card</th><th className="p-1.5">Grade</th><th className="p-1.5">Cost</th><th className="p-1.5">My value</th><th className="p-1.5">Status</th></tr>
                    </thead>
                    <tbody>
                      {csv.rows.slice(0, 200).map((r: CsvRowResult) => (
                        <tr key={r.line} className="border-t border-slate-800/70">
                          <td className="p-1.5 tabular text-slate-500">{r.line}</td>
                          <td className="p-1.5 text-slate-200">{r.ok ? `${r.slab.year || ""} ${r.slab.brandSet} ${r.slab.subjectName}`.trim() : r.raw.subjectName || "—"}</td>
                          <td className="p-1.5 text-slate-300">{r.ok ? `${r.slab.grader} ${r.slab.grade || "Auth"}` : `${r.raw.grader ?? ""} ${r.raw.grade ?? ""}`}</td>
                          <td className="p-1.5 tabular text-slate-300">{r.ok ? `$${r.slab.cost.toFixed(2)}` : r.raw.cost ?? ""}</td>
                          <td className="p-1.5 tabular text-slate-300">{r.ok ? (r.slab.myValue != null ? `$${r.slab.myValue.toFixed(2)}` : "—") : r.raw.myValue ?? ""}</td>
                          <td className="p-1.5">{r.ok ? <span className="text-emerald-400">OK</span> : <span className="text-rose-400">{r.errors.join("; ")}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {csv.rows.length > 200 && <p className="text-[11px] text-slate-500">Showing the first 200 rows.</p>}
              </div>
            )}
            {csvReport && (
              <div className="rounded-lg border border-slate-800 p-3 text-xs">
                <p className="text-emerald-400">Imported {csvReport.imported}.</p>
                {csvReport.skipped.map((s) => (
                  <p key={`${s.line}-${s.reason}`} className="text-slate-300"><span className="text-slate-500">{s.line ? `Row ${s.line}` : "Note"}</span> — {s.reason}</p>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>{csvReport ? "Done" : "Cancel"}</Button>
              <Button onClick={doCsvImport} disabled={!csv || csvValid === 0 || save.pending || vaultBlocked || atSlabCap || Boolean(csvReport)}>
                {save.pending ? <Loader2 className="animate-spin" /> : <Upload />}Import {csvValid || ""} slab{csvValid === 1 ? "" : "s"}
              </Button>
            </div>
          </div>
        ) : mode === "manual" ? (
          <div className="space-y-4">
            <p className="text-[11px] text-slate-500">Type the details from the slab label. Works for any grader, with no PSA lookup needed. {VALUE_SOURCE_SENTENCE}</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label htmlFor="m-subject">Player or character *</Label>
                <Input id="m-subject" required maxLength={80} placeholder="e.g. Victor Wembanyama" value={manual.subjectName} onChange={setM("subjectName")} />
              </div>
              <div>
                <Label htmlFor="m-grader">Grader</Label>
                <Select id="m-grader" value={manual.grader} onChange={setM("grader")}>
                  {GRADERS.map((g) => <option key={g} value={g}>{g}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor="m-grade">Grade</Label>
                <Select id="m-grade" value={manual.grade} onChange={setM("grade")}>
                  {Array.from({ length: 20 }, (_, i) => (10 - i * 0.5).toString()).map((g) => <option key={g} value={g}>{g}</option>)}
                  <option value="0">Authentic</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="m-cert">Cert number (optional)</Label>
                <Input id="m-cert" maxLength={20} value={manual.certNumber} onChange={setM("certNumber")} placeholder="From the label" />
              </div>
              <div>
                <Label htmlFor="m-year">Year</Label>
                <Input id="m-year" type="number" min="1900" max="2100" inputMode="numeric" value={manual.year} onChange={setM("year")} placeholder="2023" />
              </div>
              <div>
                <Label htmlFor="m-cat">Type</Label>
                <Select id="m-cat" value={manual.category} onChange={(e) => setManual((m) => ({ ...m, category: e.target.value, sportOrGame: e.target.value === "tcg" ? "Pokemon" : "Basketball" }))}>
                  <option value="sports">Sports</option>
                  <option value="tcg">Trading card game</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="m-sport">{manual.category === "tcg" ? "Game" : "Sport"}</Label>
                <Input id="m-sport" maxLength={40} value={manual.sportOrGame} onChange={setM("sportOrGame")} />
              </div>
              <div>
                <Label htmlFor="m-set">Set</Label>
                <Input id="m-set" maxLength={80} value={manual.brandSet} onChange={setM("brandSet")} placeholder="Panini Prizm" />
              </div>
              <div>
                <Label htmlFor="m-num">Card #</Label>
                <Input id="m-num" maxLength={20} value={manual.cardNumber} onChange={setM("cardNumber")} placeholder="136" />
              </div>
              <div className="col-span-2">
                <Label htmlFor="m-var">Variant / parallel</Label>
                <Input id="m-var" maxLength={60} value={manual.variant} onChange={setM("variant")} placeholder="Silver (leave blank for Base)" />
              </div>
              {vaultField}
              <div>
                <Label htmlFor="m-cost">Cost basis ($, optional)</Label>
                <Input id="m-cost" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="m-acq">Acquired (optional)</Label>
                <Input id="m-acq" type="date" value={acquired} onChange={(e) => setAcquired(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="m-myvalue">My value ($, optional)</Label>
                <Input id="m-myvalue" type="number" min="0" step="0.01" inputMode="decimal" placeholder="What it's worth today" value={manual.myValue} onChange={setM("myValue")} />
              </div>
              <div className="col-span-2">
                <Label htmlFor="m-notes">Notes</Label>
                <Input id="m-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pulled from…" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>Cancel</Button>
              <Button onClick={doManualSave} disabled={!manual.subjectName.trim() || !manual.sportOrGame.trim() || save.pending || vaultBlocked || atSlabCap}>
                {save.pending ? <Loader2 className="animate-spin" /> : <Plus />}Save slab
              </Button>
            </div>
          </div>
        ) : mode === "single" ? (
          <div className="space-y-4">
            <div>
              <Label htmlFor="cert">PSA cert number</Label>
              <div className="flex gap-2">
                <Input
                  id="cert"
                  inputMode="numeric"
                  autoFocus
                  placeholder="e.g. 91827304"
                  value={cert}
                  onChange={(e) => {
                    setCert(e.target.value);
                    setPreview(null);
                  }}
                  onKeyDown={(e) => e.key === "Enter" && cert && doLookup()}
                />
                <Button variant="secondary" onClick={doLookup} disabled={!cert || lookup.pending}>
                  {lookup.pending ? <Loader2 className="animate-spin" /> : <Search />}Lookup
                </Button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Demo certs: 91827301 – 91827312. Any 6–10 digit number works in mock mode.</p>
            </div>

            {preview && (
              <div className="animate-pop-in flex gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                <SlabThumb src={preview.frontImageUrl} alt={preview.title} className="h-24 w-16" />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-slate-100">{preview.title}</p>
                  <div className="flex flex-wrap gap-1">
                    <GradeBadge spec={preview.spec} />
                    <CategoryBadge spec={preview.spec} />
                    <SourceBadge source={preview.source} />
                  </div>
                  {preview.autographGrade && <p className="text-xs text-slate-400">Auto grade: {preview.autographGrade}</p>}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {vaultField}
              <div>
                <Label htmlFor="cost">Cost basis ($, optional)</Label>
                <Input id="cost" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="acq">Acquired (optional)</Label>
                <Input id="acq" type="date" value={acquired} onChange={(e) => setAcquired(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="notes">Notes</Label>
                <Input id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Pulled from…" />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>Cancel</Button>
              <Button onClick={doSave} disabled={!preview || save.pending || vaultBlocked || atSlabCap}>
                {save.pending ? <Loader2 className="animate-spin" /> : <Plus />}Save slab
              </Button>
            </div>
          </div>
        ) : !limits.bulkImport ? (
          <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 p-6 text-center">
            <Lock className="mx-auto size-5 text-amber-400" />
            <p className="mt-2 font-semibold text-slate-100">{twa ? "Bulk cert import isn't available on this account." : "Bulk cert import is a Flipper feature"}</p>
            <p className="mt-1 text-sm text-slate-400">Paste up to {BULK_IMPORT_MAX} certs at once with automatic PSA quota management.</p>
            {!twa && <Button className="mt-3" size="sm" variant="amber" onClick={onUpgrade}>See plans</Button>}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <Label htmlFor="bulk">Paste cert numbers (newline, comma or space separated)</Label>
              <Textarea
                id="bulk"
                value={bulkRaw}
                onChange={(e) => {
                  setBulkRaw(e.target.value);
                  setBulkPreview(null);
                  setBulkReport(null);
                }}
                placeholder={"91827301\n91827302, 91827303\n91827304"}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {bulkCerts.length} unique cert{bulkCerts.length === 1 ? "" : "s"} detected{bulkCerts.length > BULK_IMPORT_MAX ? ` — only the first ${BULK_IMPORT_MAX} will be processed` : ""}.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {vaultField}
              <div>
                <Label htmlFor="bcost">Default cost basis ($)</Label>
                <Input id="bcost" type="number" min="0" step="0.01" inputMode="decimal" placeholder="0.00" value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
            </div>

            {bulkPreview && (
              <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 p-2">
                {bulkPreview.results.map((r) => (
                  <div key={r.certNumber} className="flex items-center gap-2 text-xs">
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" />
                    <span className="tabular text-slate-500">{r.certNumber}</span>
                    <span className="truncate text-slate-200">{r.title}</span>
                  </div>
                ))}
                {bulkPreview.errors.map((e) => (
                  <div key={e.cert} className="flex items-center gap-2 text-xs">
                    <AlertTriangle className="size-3.5 shrink-0 text-rose-400" />
                    <span className="tabular text-slate-500">{e.cert}</span>
                    <span className="truncate text-rose-300">{e.error}</span>
                  </div>
                ))}
              </div>
            )}

            {bulkReport && bulkReport.skipped.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs">
                <p className="mb-1 font-medium text-amber-200">Imported {bulkReport.imported}; skipped {bulkReport.skipped.length}:</p>
                {bulkReport.skipped.map((s) => (
                  <p key={s.cert} className="text-slate-300"><span className="tabular text-slate-500">{s.cert}</span> — {s.reason}</p>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={doBulkPreview} disabled={bulkCerts.length === 0 || lookup.pending}>
                {lookup.pending ? <Loader2 className="animate-spin" /> : <Search />}Preview
              </Button>
              <Button onClick={doBulkImport} disabled={bulkCerts.length === 0 || save.pending || vaultBlocked}>
                {save.pending ? <Loader2 className="animate-spin" /> : <Layers />}Import {bulkPreview ? bulkPreview.results.length : bulkCerts.length}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
