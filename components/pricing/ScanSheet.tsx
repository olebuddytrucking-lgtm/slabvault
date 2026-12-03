"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, ExternalLink, Flashlight, ImageUp, Keyboard, Loader2, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { certFromScan, SCAN_FORMATS, type ScanResult } from "@/lib/certs/certFromScan";
import { verifyLink } from "@/lib/certs/verify";
import { cn } from "@/lib/utils";
import { GRADERS, type Grader } from "@/types/database";

/** Self-hosted ZXing WebAssembly (no third-party CDN). Copied from node_modules/zxing-wasm/dist/reader (zxing-wasm 3.1.8). */
export const ZXING_WASM_PATH = "/vendor/zxing/zxing_reader.wasm";

interface DetectedCode {
  rawValue: string;
  format: string;
}
interface Detector {
  detect(source: CanvasImageSource | ImageBitmap | Blob): Promise<DetectedCode[]>;
}

/** Chrome on Android has a built-in BarcodeDetector; everywhere else we lazy-load the ZXing ponyfill. */
async function createDetector(): Promise<Detector> {
  const formats = [...SCAN_FORMATS];
  const Native = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      const usable = formats.filter((f) => supported.includes(f));
      if (usable.includes("code_128") && usable.includes("qr_code")) return new Native({ formats: usable });
    } catch {
      // fall through to the ponyfill
    }
  }
  const mod = await import("barcode-detector/ponyfill");
  mod.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM_PATH : prefix + path),
    },
  });
  return new mod.BarcodeDetector({ formats }) as unknown as Detector;
}

type Phase =
  | { kind: "starting" }
  | { kind: "scanning" }
  | { kind: "denied" }
  | { kind: "no-camera" }
  | { kind: "error"; message: string }
  | { kind: "confirm"; result: Extract<ScanResult, { ok: true }> };

const SLOW_HINT_MS = 8000;

export function ScanSheet({
  open,
  onClose,
  onConfirmed,
  defaultGrader,
}: {
  open: boolean;
  onClose: () => void;
  /** Called after the user confirms the number AND taps a grader. */
  onConfirmed: (certNumber: string, grader: Grader) => void;
  defaultGrader?: Grader;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<Detector | null>(null);
  const loopRef = useRef<number | null>(null);
  const startedAt = useRef(0);
  const slowRef = useRef(false);
  const [phase, setPhase] = useState<Phase>({ kind: "starting" });
  const [hint, setHint] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cert, setCert] = useState("");
  const [grader, setGrader] = useState<Grader | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const stopCamera = useCallback(() => {
    if (loopRef.current != null) window.clearTimeout(loopRef.current);
    loopRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setTorchOn(false);
  }, []);

  const handleCodes = useCallback(
    (codes: DetectedCode[]): boolean => {
      for (const c of codes) {
        const r = certFromScan(c.rawValue, c.format);
        if (r.ok) {
          stopCamera();
          setCert(r.confirm ? r.confirm.suggested : r.certNumber);
          setGrader(null);
          setPhase({ kind: "confirm", result: r });
          if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(60);
          return true;
        }
        setHint(r.error);
      }
      return false;
    },
    [stopCamera],
  );

  const tick = useCallback(async () => {
    const video = videoRef.current;
    const det = detectorRef.current;
    if (!video || !det || !streamRef.current) return;
    if (video.readyState >= 2) {
      try {
        const codes = await det.detect(video);
        if (handleCodes(codes)) return;
      } catch {
        // a single failed frame is fine
      }
    }
    if (!slowRef.current && Date.now() - startedAt.current > SLOW_HINT_MS) {
      slowRef.current = true;
      setSlow(true);
    }
    if (streamRef.current) loopRef.current = window.setTimeout(() => void tick(), 220);
  }, [handleCodes]);

  const start = useCallback(async () => {
    stopCamera();
    setPhase({ kind: "starting" });
    setHint(null);
    setSlow(false);
    slowRef.current = false;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      setPhase({ kind: "no-camera" });
      return;
    }
    try {
      detectorRef.current ??= await createDetector();
    } catch {
      setPhase({ kind: "error", message: "The scanner couldn't load. Check your connection and try again, or type the cert number." });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
      setTorchAvailable(Boolean(caps.torch));
      setPhase({ kind: "scanning" });
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      startedAt.current = Date.now();
      loopRef.current = window.setTimeout(() => void tick(), 300);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") setPhase({ kind: "denied" });
      else if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError") setPhase({ kind: "no-camera" });
      else setPhase({ kind: "error", message: "The camera didn't start. Close other apps using it and try again, or type the cert number." });
    }
  }, [stopCamera, tick]);

  useEffect(() => {
    if (!open) return;
    void start();
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape closes only this sheet, not the Add slab dialog underneath.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      stopCamera();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn(!torchOn);
    } catch {
      setTorchAvailable(false);
    }
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setHint(null);
    try {
      detectorRef.current ??= await createDetector();
      const bitmap = await createImageBitmap(file);
      const codes = await detectorRef.current.detect(bitmap);
      if (!handleCodes(codes) && codes.length === 0) setHint("We couldn't find a barcode in that photo. Get closer to the label and avoid glare.");
    } catch {
      setHint("We couldn't read that photo. Try another one, or type the cert number.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const close = () => {
    stopCamera();
    onClose();
  };

  if (!open) return null;

  const confirm = phase.kind === "confirm" ? phase.result : null;
  const digitsOk = /^\d{6,12}$/.test(cert);
  const vl = grader && digitsOk ? verifyLink(grader, cert) : null;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-slate-950" role="dialog" aria-modal="true" aria-label="Slab Scan">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <h2 className="text-base font-semibold text-slate-100">Slab Scan</h2>
        <button onClick={close} className="inline-flex size-11 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100" aria-label="Close scanner">
          <X className="size-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!confirm && (
          <div className="relative mx-auto aspect-[3/4] max-h-[60vh] w-full max-w-md overflow-hidden bg-black sm:aspect-video">
            <video ref={videoRef} className="h-full w-full object-cover" playsInline muted aria-hidden />
            {/* Framing guide for the label */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-[28%] w-[84%] rounded-xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
            </div>
            <p className="pointer-events-none absolute inset-x-0 top-3 px-4 text-center text-xs font-medium text-white drop-shadow">Line up the barcode or QR code on the slab label</p>
            {phase.kind === "starting" && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300"><Loader2 className="mr-2 size-4 animate-spin" />Starting camera…</div>
            )}
            {phase.kind === "scanning" && torchAvailable && (
              <button onClick={toggleTorch} className={cn("absolute bottom-3 right-3 inline-flex h-11 items-center gap-1 rounded-full px-4 text-sm font-medium", torchOn ? "bg-amber-400 text-slate-950" : "bg-slate-900/80 text-slate-100")} aria-pressed={torchOn}>
                <Flashlight className="size-4" />Torch
              </button>
            )}
          </div>
        )}

        <div className="mx-auto max-w-md space-y-3 p-4">
          {phase.kind === "scanning" && (
            <p className="text-center text-sm text-slate-300">
              {slow ? `Still looking… Move closer, hold steady, avoid glare${torchAvailable ? ", or try the torch." : ", or add more light."}` : "Hold the slab steady inside the box."}
            </p>
          )}
          {hint && !confirm && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-100"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{hint}</p>
          )}
          {phase.kind === "denied" && (
            <div role="alert" className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-100">
              <p className="font-medium">Camera access is blocked.</p>
              <p className="text-xs leading-5">
                In Chrome: tap the icon left of the address bar → Permissions → Camera → Allow, then try again. In the SlabVault app on Android: Settings → Apps → SlabVault (or Chrome) → Permissions → Camera → Allow.
              </p>
              <p className="text-xs">You can also use a photo of the label instead.</p>
            </div>
          )}
          {phase.kind === "no-camera" && (
            <p role="alert" className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-300">We couldn&apos;t find a camera we can use here. Use a photo of the label, or type the cert number.</p>
          )}
          {phase.kind === "error" && <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-100">{phase.message}</p>}

          {confirm && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-medium text-emerald-300"><CheckCircle2 className="size-5" />Code read</p>
              {confirm.confirm && (
                <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-100">
                  We read {confirm.confirm.read}. Is the cert {confirm.confirm.suggested}? Check the number printed on the label and fix it below if needed.
                </p>
              )}
              {confirm.checkPrinted && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-100">Check this against the number printed on the label.</p>}
              <div>
                <Label htmlFor="scan-cert">Cert number</Label>
                <Input id="scan-cert" className="h-12 text-lg tracking-wider" inputMode="numeric" value={cert} onChange={(e) => setCert(e.target.value.replace(/\D/g, ""))} />
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-slate-300">Which grader is on the label?{confirm.graderHint ? ` (the code points to ${confirm.graderHint})` : ""}</p>
                <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Grader">
                  {GRADERS.map((g) => (
                    <button
                      key={g}
                      role="radio"
                      aria-checked={grader === g}
                      onClick={() => setGrader(g)}
                      className={cn(
                        "h-12 rounded-lg border text-sm font-semibold",
                        grader === g ? "border-amber-400 bg-amber-400 text-slate-950" : confirm.graderHint === g || (!confirm.graderHint && defaultGrader === g) ? "border-amber-400/60 text-amber-200" : "border-slate-700 text-slate-200",
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              {vl && (
                <a href={vl.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1 text-xs text-sky-400 hover:underline">
                  {vl.label}{vl.deepLink ? "" : " (type the number there)"} <ExternalLink className="size-3" />
                </a>
              )}
              <div className="flex gap-2">
                <Button variant="secondary" className="h-12 flex-1" onClick={() => void start()}><RotateCcw />Scan again</Button>
                <Button className="h-12 flex-1" disabled={!grader || !digitsOk} onClick={() => grader && onConfirmed(cert, grader)}>Use this cert</Button>
              </div>
              {!grader && <p className="text-center text-[11px] text-slate-500">Tap the grader to continue. Next you&apos;ll confirm the card details.</p>}
            </div>
          )}

          {!confirm && (
            <div className="grid grid-cols-2 gap-2">
              {(phase.kind === "denied" || phase.kind === "no-camera" || phase.kind === "error") && (
                <Button variant="secondary" className="col-span-2 h-12" onClick={() => void start()}><Camera />Try the camera again</Button>
              )}
              <label className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-700 text-sm text-slate-200 hover:bg-slate-800">
                {photoBusy ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />}Use a photo
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void onPhoto(e.target.files?.[0])} />
              </label>
              <Button variant="ghost" className="h-12" onClick={close}><Keyboard />Type it instead</Button>
            </div>
          )}
          <p className="text-center text-[11px] text-slate-500">The image is read on your device and never uploaded. Nothing is looked up on graders&apos; websites.</p>
        </div>
      </div>
    </div>
  );
}
