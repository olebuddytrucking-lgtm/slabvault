"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ScanLine, Sparkles } from "lucide-react";
import { CameraCapture } from "@/components/grade-check/CameraCapture";
import { CropAdjust } from "@/components/grade-check/CropAdjust";
import { gradedFromForm, PriceFields, toNum, type PriceForm } from "@/components/grade-check/PriceFields";
import { ResultView } from "@/components/grade-check/ResultView";
import { GcButton, GcCard, GcLink } from "@/components/grade-check/ui";
import { analyzeCard, type AnalyzeResponse } from "@/lib/grading/client-api";
import { grayOf, toJpegDataUrl } from "@/lib/grading/client-image";
import { detectHandles } from "@/lib/grading/edge-detect";
import type { CardHandles } from "@/lib/grading/centering";
import type { GradeCheck, UserGradeSettings } from "@/types/database";

interface Shot {
  dataUrl: string;
  aspect: number;
  handles: CardHandles;
}

type Step = "front" | "front-crop" | "back" | "back-crop" | "details" | "analyzing" | "result" | "problem";

export function initialPriceForm(settings: UserGradeSettings): PriceForm {
  const graded: Record<string, string> = {};
  for (const [k, v] of Object.entries(settings.graded_value_defaults)) if (v) graded[k] = String(v);
  return { name: "", year: "", setName: "", cardNumber: "", raw: "", graded, fee: String(settings.default_fee), shipping: String(settings.default_shipping) };
}

export function shotFromCanvas(c: HTMLCanvasElement): Shot {
  return { dataUrl: toJpegDataUrl(c), aspect: c.width / c.height, handles: detectHandles(grayOf(c, 256)) };
}

export function CheckFlow({ settings, demo, freeLeft }: { settings: UserGradeSettings; demo: boolean; freeLeft: number | null }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("front");
  const [front, setFront] = useState<Shot | null>(null);
  const [back, setBack] = useState<Shot | null>(null);
  const [form, setForm] = useState<PriceForm>(() => initialPriceForm(settings));
  const [problem, setProblem] = useState<Exclude<AnalyzeResponse, { ok: true }> | null>(null);
  const [result, setResult] = useState<GradeCheck | null>(null);
  const [useDemo, setUseDemo] = useState(demo);

  async function submit(asDemo = useDemo) {
    if (!front) return;
    setStep("analyzing");
    const r = await analyzeCard({
      demo: asDemo,
      front: { image: front.dataUrl, handles: front.handles },
      back: back ? { image: back.dataUrl, handles: back.handles } : null,
      card: { name: form.name, year: form.year ? Number(form.year) : null, setName: form.setName || null, cardNumber: form.cardNumber || null },
      rawValue: toNum(form.raw),
      gradedValues: gradedFromForm(form.graded),
      fee: toNum(form.fee),
      shipping: toNum(form.shipping),
    });
    if (r.ok) {
      if (r.demo) {
        setResult(r.check);
        setStep("result");
      } else {
        router.push(`/grade-check/${r.check.id}`);
        router.refresh();
      }
      return;
    }
    setProblem(r);
    setStep("problem");
  }

  function reset() {
    setFront(null);
    setBack(null);
    setResult(null);
    setProblem(null);
    setForm((f) => ({ ...initialPriceForm(settings), fee: f.fee, shipping: f.shipping, graded: {} }));
    setStep("front");
  }

  if (step === "front") return <CameraCapture key="front" stepLabel="1 · Front" onImage={(c) => { setFront(shotFromCanvas(c)); setStep("front-crop"); }} />;
  if (step === "front-crop" && front)
    return <CropAdjust key="fc" imageUrl={front.dataUrl} aspect={front.aspect} initial={front.handles} side="front" onRetake={() => setStep("front")} onConfirm={(h) => { setFront({ ...front, handles: h }); setStep("back"); }} />;
  if (step === "back") return <CameraCapture key="back" stepLabel="2 · Back" onImage={(c) => { setBack(shotFromCanvas(c)); setStep("back-crop"); }} onSkip={() => { setBack(null); setStep("details"); }} />;
  if (step === "back-crop" && back)
    return <CropAdjust key="bc" imageUrl={back.dataUrl} aspect={back.aspect} initial={back.handles} side="back" onRetake={() => setStep("back")} onConfirm={(h) => { setBack({ ...back, handles: h }); setStep("details"); }} />;

  if (step === "details")
    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center gap-3">
          {front && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={front.dataUrl} alt="Front photo" className="h-20 w-14 rounded-lg border border-gc-border object-cover" />
          )}
          {back ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={back.dataUrl} alt="Back photo" className="h-20 w-14 rounded-lg border border-gc-border object-cover" />
          ) : (
            <p className="text-xs text-gc-muted">No back photo. The result will be less certain.</p>
          )}
        </div>
        <GcCard>
          <PriceFields value={form} onChange={setForm} />
        </GcCard>
        {freeLeft != null && !useDemo && <p className="text-center text-sm text-gc-muted">This uses 1 of your {freeLeft} free checks left this month.</p>}
        <GcButton type="submit" className="w-full text-base"><ScanLine />Check this card</GcButton>
      </form>
    );

  if (step === "analyzing")
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="relative mx-auto w-full max-w-xs overflow-hidden rounded-2xl border border-gc-border gc-shimmer" style={{ aspectRatio: `${front?.aspect ?? 0.72}` }}>
          {front && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={front.dataUrl} alt="Analyzing your card" className="size-full object-cover opacity-80" />
          )}
        </div>
        <p role="status" className="text-center text-gc-muted">Checking centering, corners, edges and surface…</p>
      </div>
    );

  if (step === "result" && result) return <ResultView check={result} imageUrl={front?.dataUrl ?? null} demo onCheckAnother={reset} />;

  // problem
  const p = problem;
  return (
    <GcCard className="space-y-4 text-center">
      <AlertTriangle className="mx-auto size-10 text-gc-gold" aria-hidden />
      <h2 className="text-xl font-semibold">
        {p?.code === "RETAKE" ? "Let's retake that photo" : p?.code === "QUOTA" ? "You're out of free checks" : p?.code === "WARMING_UP" ? "Grade Check is warming up" : "Something went wrong"}
      </h2>
      <p className="text-gc-muted">{p?.message}</p>
      <div className="mx-auto grid max-w-sm gap-3">
        {p?.code === "RETAKE" && <GcButton onClick={() => setStep(p.side === "back" ? "back" : "front")}>Retake {p.side === "back" ? "back" : "front"} photo</GcButton>}
        {p?.code === "QUOTA" && <GcLink href="/upgrade?from=quota">See Pro: unlimited checks</GcLink>}
        {p?.code === "WARMING_UP" && (
          <GcButton
            onClick={() => {
              setUseDemo(true);
              void submit(true);
            }}
          >
            <Sparkles />See a demo result instead
          </GcButton>
        )}
        {(p?.code === "ERROR" || p?.code === "INVALID" || p?.code === "RATE") && <GcButton onClick={() => void submit()}>Try again</GcButton>}
        <GcButton variant="secondary" onClick={() => setStep("details")}>Back to details</GcButton>
        <Link href="/grade-check" className="inline-flex min-h-12 items-center justify-center text-sm text-gc-muted hover:text-gc-text">Back to Grade Check</Link>
      </div>
    </GcCard>
  );
}
