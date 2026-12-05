"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Heart, Loader2, Plus, ScanBarcode, Search, Trash2 } from "lucide-react";
import { addWant, getWantList, removeWant, saveAlertSettings, searchWantCards } from "@/app/actions/want-list";
import { lookupCertEntryAction } from "@/app/actions/cert-entry";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { useAction } from "@/components/dashboard/use-action";
import { useTwa } from "@/components/twa-provider";
import { ConfidenceChip } from "@/components/pricing/ConfidenceChip";
import { NOT_ENOUGH_SALES, valueSubline } from "@/lib/pricing/fairValue";
import { ScanSheet } from "@/components/pricing/ScanSheet";
import type { CardSearchHit } from "@/lib/pricing/store";
import type { WantListData } from "@/lib/pricing/types";
import { wantListCapMessage } from "@/lib/tiers";
import { PAID_LINK_DISCLOSURE } from "@/lib/pricing/disclosure";
import { formatGrade, formatUsd } from "@/lib/utils";
import { GRADERS, type Grader } from "@/types/database";

export const ALERTS_COMING_SOON = "Coming soon, starts when live listings are connected";

const GRADE_OPTIONS = Array.from({ length: 19 }, (_, i) => String(10 - i * 0.5));
const TAP = "h-11";

type AddMode = "search" | "cert" | "manual";

interface WantForm {
  cardSpecId: string | null;
  subjectName: string;
  year: string;
  brandSet: string;
  cardNumber: string;
  variant: string;
  grader: Grader;
  gradeMin: string;
  gradeMax: string;
  maxPrice: string;
  notes: string;
}

const EMPTY: WantForm = { cardSpecId: null, subjectName: "", year: "", brandSet: "", cardNumber: "", variant: "", grader: "PSA", gradeMin: "10", gradeMax: "10", maxPrice: "", notes: "" };

export function WantListPanel({ onUpgrade }: { onUpgrade?: () => void }) {
  const twa = useTwa();
  const [data, setData] = useState<WantListData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<AddMode>("search");
  const [form, setForm] = useState<WantForm>(EMPTY);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CardSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [certGrader, setCertGrader] = useState<Grader>("PSA");
  const [cert, setCert] = useState("");
  const [certNote, setCertNote] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [pct, setPct] = useState("10");
  const [emailOn, setEmailOn] = useState(true);
  const act = useAction();
  const lookup = useAction();
  const searchSeq = useRef(0);

  const load = useCallback(async () => {
    const res = await getWantList();
    if (res.ok) {
      setData(res.data);
      setPct(String(res.data.settings.under_value_pct));
      setEmailOn(res.data.settings.email_alerts);
      setLoadError(null);
    } else setLoadError(res.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    const t = setTimeout(async () => {
      const res = await searchWantCards(q);
      if (seq !== searchSeq.current) return;
      setHits(res.ok ? res.data : []);
      setSearching(false);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const set = (k: keyof WantForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pick = (h: CardSearchHit) => {
    setForm((f) => ({ ...f, cardSpecId: h.specId, subjectName: h.subjectName, year: h.year ? String(h.year) : "", brandSet: h.brandSet, cardNumber: h.cardNumber, variant: h.variant === "Base" ? "" : h.variant }));
    setHits([]);
    setQuery("");
  };

  const doCertLookup = (raw: string, grader: Grader) => {
    setCertNote(null);
    lookup.run(() => lookupCertEntryAction({ input: raw, grader }), {
      refresh: false,
      onSuccess: (r) => {
        if (r.status === "found") {
          const s = r.lookup.spec;
          setForm((f) => ({ ...f, cardSpecId: null, subjectName: s.subject_name, year: s.year ? String(s.year) : "", brandSet: s.brand_set, cardNumber: s.card_number, variant: s.variant === "Base" ? "" : s.variant, grader: r.lookup.grader, gradeMin: String(s.grade || 10), gradeMax: String(s.grade || 10) }));
          setCertNote("Card details filled in from that cert. Check them, then pick the grades you want.");
        } else {
          setForm((f) => ({ ...f, grader: r.grader }));
          setCertNote(`${r.reason.replace(/Fill in the details from the label\.?/, "")} Type the card details below.`.trim());
          setMode("manual");
        }
      },
    });
  };

  const valid = form.subjectName.trim() && form.cardNumber.trim() && Number(form.gradeMin) <= Number(form.gradeMax);
  const atLimit = data ? data.items.length >= data.limit : false;

  const submit = () =>
    act.run(
      () =>
        addWant({
          cardSpecId: form.cardSpecId,
          subjectName: form.subjectName,
          year: form.year === "" ? null : Number(form.year),
          brandSet: form.brandSet,
          cardNumber: form.cardNumber,
          variant: form.variant,
          grader: form.grader,
          gradeMin: Number(form.gradeMin),
          gradeMax: Number(form.gradeMax),
          maxPrice: form.maxPrice === "" ? null : Number(form.maxPrice),
          notes: form.notes || null,
        }),
      {
        success: "Added to your want list",
        refresh: false,
        onSuccess: () => {
          setForm(EMPTY);
          setCert("");
          setCertNote(null);
          void load();
        },
      },
    );

  const remove = (id: string) => {
    if (!confirm("Remove this card from your want list?")) return;
    act.run(() => removeWant(id), { success: "Removed", refresh: false, onSuccess: () => void load() });
  };

  const saveSettings = () =>
    act.run(() => saveAlertSettings({ underValuePct: Number(pct), emailAlerts: emailOn }), { success: "Price alert settings saved", refresh: false, onSuccess: () => void load() });

  if (loadError) return <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">{loadError}</p>;
  if (!data) return <p className="p-4 text-sm text-slate-400"><Loader2 className="mr-1 inline size-4 animate-spin" />Loading your want list…</p>;
  if (!data.available) return <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-sm text-slate-400">The want list is being switched on. Please check back soon.</p>;

  const usage = Number.isFinite(data.limit) ? `${data.items.length}/${data.limit} used.` : `${data.items.length} saved.`;

  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs leading-5 text-slate-400">
        <strong className="text-slate-200">Want list:</strong> save cards you&apos;re hunting by grader and grade (or a grade range), with an optional max price. Each grade shows its own sales-based value and confidence.{" "}
        <span className="text-sky-300">Price alerts:</span> {data.alertsLive ? "on." : `${ALERTS_COMING_SOON}.`}
      </p>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Add a card</CardTitle>
            <CardDescription>{usage}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {atLimit ? (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100">
                <p>{wantListCapMessage(data.limit, twa ? "play" : "web")}</p>
                {!twa && onUpgrade && <Button size="sm" variant="amber" onClick={onUpgrade}>See plans</Button>}
              </div>
            ) : (
              <>
                <Tabs<AddMode>
                  value={mode}
                  onChange={setMode}
                  size="sm"
                  items={[
                    { value: "search", label: <><Search className="size-3.5" />Search</> },
                    { value: "cert", label: <><ScanBarcode className="size-3.5" />By cert</> },
                    { value: "manual", label: <>Type it in</> },
                  ]}
                />
                {mode === "search" && (
                  <div className="relative">
                    <Label htmlFor="want-q">Search cards by player or character</Label>
                    <Input id="want-q" className={TAP} placeholder="e.g. Wembanyama" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
                    {searching && <Loader2 className="absolute right-3 top-8 size-4 animate-spin text-slate-500" />}
                    {hits.length > 0 && (
                      <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-xl" role="listbox">
                        {hits.map((h, i) => (
                          <li key={`${h.specId}-${i}`}>
                            <button type="button" className="w-full px-3 py-2.5 text-left text-sm text-slate-200 hover:bg-slate-800" onClick={() => pick(h)}>
                              {[h.year || "", h.brandSet, h.subjectName, `#${h.cardNumber}`, h.variant && h.variant !== "Base" ? h.variant : ""].filter(Boolean).join(" ")}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {query.trim().length >= 2 && !searching && hits.length === 0 && <p className="mt-1 text-[11px] text-slate-500">No matches yet. Try &ldquo;Type it in&rdquo;.</p>}
                  </div>
                )}
                {mode === "cert" && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-[6rem_1fr] gap-2">
                      <div>
                        <Label htmlFor="want-cg">Grader</Label>
                        <Select id="want-cg" className={TAP} value={certGrader} onChange={(e) => setCertGrader(e.target.value as Grader)}>
                          {GRADERS.map((g) => <option key={g}>{g}</option>)}
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="want-cert">Cert number</Label>
                        <Input id="want-cert" className={TAP} inputMode="numeric" value={cert} onChange={(e) => setCert(e.target.value)} placeholder="Any slab of this card" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" className={TAP} onClick={() => setScanOpen(true)}><ScanBarcode />Slab Scan</Button>
                      <Button size="sm" variant="secondary" className={TAP} disabled={!cert.trim() || lookup.pending} onClick={() => doCertLookup(cert, certGrader)}>
                        {lookup.pending ? <Loader2 className="animate-spin" /> : <Search />}Look up
                      </Button>
                    </div>
                    <p className="text-[11px] text-slate-500">Uses the card details only. It doesn&apos;t add the slab to your vault.</p>
                  </div>
                )}
                {certNote && <p className="text-xs text-sky-300">{certNote}</p>}

                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <Label htmlFor="want-name">Player or character *</Label>
                    <Input id="want-name" className={TAP} maxLength={80} value={form.subjectName} onChange={set("subjectName")} />
                  </div>
                  <div>
                    <Label htmlFor="want-year">Year</Label>
                    <Input id="want-year" className={TAP} type="number" inputMode="numeric" min="1900" max="2100" value={form.year} onChange={set("year")} />
                  </div>
                  <div>
                    <Label htmlFor="want-num">Card # *</Label>
                    <Input id="want-num" className={TAP} maxLength={20} value={form.cardNumber} onChange={set("cardNumber")} />
                  </div>
                  <div className="col-span-2">
                    <Label htmlFor="want-set">Set</Label>
                    <Input id="want-set" className={TAP} maxLength={80} value={form.brandSet} onChange={set("brandSet")} placeholder="Panini Prizm" />
                  </div>
                  <div className="col-span-2">
                    <Label htmlFor="want-var">Variant / parallel</Label>
                    <Input id="want-var" className={TAP} maxLength={60} value={form.variant} onChange={set("variant")} placeholder="Leave blank for Base" />
                  </div>
                  <div>
                    <Label htmlFor="want-grader">Grader</Label>
                    <Select id="want-grader" className={TAP} value={form.grader} onChange={set("grader")}>
                      {GRADERS.map((g) => <option key={g}>{g}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="want-max">Max price ($)</Label>
                    <Input id="want-max" className={TAP} type="number" inputMode="decimal" min="0" step="0.01" value={form.maxPrice} onChange={set("maxPrice")} placeholder="Optional" />
                  </div>
                  <div>
                    <Label htmlFor="want-gmin">Lowest grade</Label>
                    <Select id="want-gmin" className={TAP} value={form.gradeMin} onChange={set("gradeMin")}>
                      {GRADE_OPTIONS.map((g) => <option key={g}>{g}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="want-gmax">Highest grade</Label>
                    <Select id="want-gmax" className={TAP} value={form.gradeMax} onChange={set("gradeMax")}>
                      {GRADE_OPTIONS.map((g) => <option key={g}>{g}</option>)}
                    </Select>
                  </div>
                  <div className="col-span-2">
                    <Label htmlFor="want-notes">Notes</Label>
                    <Input id="want-notes" className={TAP} maxLength={500} value={form.notes} onChange={set("notes")} placeholder="Centering matters, etc." />
                  </div>
                </div>
                {Number(form.gradeMin) > Number(form.gradeMax) && <p className="text-xs text-rose-400">The lowest grade must be at or below the highest grade.</p>}
                <Button className={`${TAP} w-full`} disabled={!valid || act.pending} onClick={submit}>
                  {act.pending ? <Loader2 className="animate-spin" /> : <Plus />}Add to want list
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-3 lg:col-span-2">
          {data.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
              <Heart className="size-6 text-amber-400" />
              Nothing on your want list yet. Add a card you&apos;re hunting.
            </div>
          ) : (
            data.items.map((w) => (
              <article key={w.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-100">{w.title}</h4>
                    <p className="text-xs text-slate-400">
                      {w.max_price != null ? `Max price ${formatUsd(w.max_price)}` : "No max price"}
                      {w.notes ? ` · ${w.notes}` : ""}
                    </p>
                  </div>
                  <button onClick={() => remove(w.id)} disabled={act.pending} className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" aria-label={`Remove ${w.title} from your want list`}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {w.values.map((v) => (
                    <li key={v.grade} className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/50 px-2 py-1.5 text-xs">
                      <span className="text-slate-300">{w.grader} {formatGrade(v.grade)}</span>
                      <span className="flex items-center gap-1.5">
                        <span className="tabular font-semibold text-amber-200">{v.value != null ? formatUsd(v.value) : NOT_ENOUGH_SALES}</span>
                        <ConfidenceChip confidence={v.confidence} className="text-[10px]" />
                      </span>
                      {v.n > 0 && <span className="w-full text-[10px] text-slate-500">{valueSubline({ basis: "sales", n: v.n, collectors: v.collectors })}</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex items-start gap-1.5 text-[11px] text-slate-500">
                  <BellRing className="mt-0.5 size-3 shrink-0" />
                  <span>Price alerts: {data.alertsLive ? w.alertNote : ALERTS_COMING_SOON}.{!data.alertsLive && w.alertThreshold == null ? " Add a max price to get price alerts until there are enough sales." : ""}</span>
                </p>
              </article>
            ))
          )}

          <Card>
            <CardHeader>
              <CardTitle>Price alert settings</CardTitle>
              <CardDescription>Price alerts fire at or below the lower of your max price or the fair value minus this percentage (the fair-value limit applies only at High or Medium confidence; Low and None confidence use your max price only).</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-end gap-3">
              <div className="w-32">
                <Label htmlFor="want-pct">Under value by (%)</Label>
                <Input id="want-pct" className={TAP} type="number" inputMode="decimal" min="0" max="90" step="0.5" value={pct} onChange={(e) => setPct(e.target.value)} />
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
                <input type="checkbox" className="size-5 accent-amber-400" checked={emailOn} onChange={(e) => setEmailOn(e.target.checked)} />
                Email me price alerts
              </label>
              <Button size="sm" variant="secondary" className={TAP} disabled={act.pending} onClick={saveSettings}>Save</Button>
              {!data.emailsEnabled && <p className="w-full text-[11px] text-slate-500">Price alert emails aren&apos;t being sent yet. When they start, it&apos;s at most one email a day, with an unsubscribe link in every one.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Price alerts</CardTitle>
              <CardDescription>{data.alertsLive ? "Listings that matched your want list, with why each one matched." : ALERTS_COMING_SOON + "."}</CardDescription>
            </CardHeader>
            <CardContent>
              {data.alerts.length === 0 ? (
                <p className="text-xs text-slate-500">No price alerts yet.</p>
              ) : (
                <ul className="space-y-2">
                  {!twa && <li className="text-[11px] text-slate-500">{PAID_LINK_DISCLOSURE}</li>}
                  {data.alerts.map((a) => (
                    <li key={a.id} className="rounded-lg border border-slate-800 p-2 text-xs">
                      {twa ? (
                        <p className="font-medium text-slate-200">{a.listing_title}</p>
                      ) : (
                        <a href={`/go/${a.id}?s=other`} target="_blank" rel="sponsored nofollow noopener" className="font-medium text-sky-300 hover:underline">{a.listing_title}</a>
                      )}
                      <p className="text-slate-400">{formatUsd(a.listing_price)} · {new Date(a.created_at).toLocaleString()}</p>
                      <p className="text-slate-500">Why this matched: {a.why_matched.map((p) => p.text).join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ScanSheet
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onConfirmed={(certNumber, grader) => {
          setScanOpen(false);
          setCert(certNumber);
          setCertGrader(grader);
          doCertLookup(certNumber, grader);
        }}
      />
    </div>
  );
}
