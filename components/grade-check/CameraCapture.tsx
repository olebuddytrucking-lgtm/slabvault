"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Flashlight, FlashlightOff, ImageUp, SkipForward } from "lucide-react";
import { captureVideo, fileToCanvas, grayOf } from "@/lib/grading/client-image";
import { GUIDE_RECT } from "@/lib/grading/edge-detect";
import { glareFraction, laplacianVariance, meanBrightness, px } from "@/lib/grading/image-quality";
import { GcButton } from "@/components/grade-check/ui";

/** Capture box is portrait 3:4; the card guide (63×88mm ≈ 0.716) sits inside it. */
const BOX_ASPECT = 3 / 4;

type TorchCaps = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraint = MediaTrackConstraintSet & { torch?: boolean };

const TIPS = ["Plain dark background", "Out of the sleeve", "Soft, even light"];

/** Edge strength along the guide frame vs. the rest of the picture → "lined up?" */
function helperFor(video: HTMLVideoElement): string {
  const g = grayOf(video, 96, BOX_ASPECT);
  if (meanBrightness(g) < 30) return "Too dark. Find softer, brighter light.";
  if (glareFraction(g) > 0.04) return "Glare spotted. Tilt the card away from the light.";
  const { data, width: w, height: h } = g;
  const xs = [Math.round(GUIDE_RECT.left * w), Math.round(GUIDE_RECT.right * w)];
  const ys = [Math.round(GUIDE_RECT.top * h), Math.round(GUIDE_RECT.bottom * h)];
  let edge = 0;
  let n = 0;
  for (let y = ys[0]!; y < ys[1]!; y += 2) for (const x of xs) {
    edge += Math.abs(px(data, y * w + x + 2) - px(data, y * w + x - 2));
    n++;
  }
  for (let x = xs[0]!; x < xs[1]!; x += 2) for (const y of ys) {
    edge += Math.abs(px(data, (y + 2) * w + x) - px(data, (y - 2) * w + x));
    n++;
  }
  const avgEdge = n ? edge / n : 0;
  if (avgEdge < 18) return "Line the card up inside the frame.";
  if (laplacianVariance(g) < 40) return "Card lined up. Hold steady…";
  return "Card lined up. Hold steady… then tap the shutter.";
}

export function CameraCapture({ stepLabel, onImage, onSkip }: { stepLabel: string; onImage: (c: HTMLCanvasElement) => void; onSkip?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [torchOk, setTorchOk] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [helper, setHelper] = useState("Starting camera…");
  const [flash, setFlash] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser can't open the camera. Use “Upload photo” instead.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => undefined);
        }
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as TorchCaps;
        setTorchOk(Boolean(caps.torch));
        setReady(true);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        setError(name === "NotAllowedError" ? "Camera permission was blocked. Allow it in your browser settings, or use “Upload photo”." : "Couldn't open the camera. Use “Upload photo” instead.");
      }
    }
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const v = videoRef.current;
      if (v && v.videoWidth) {
        try {
          setHelper(helperFor(v));
        } catch {
          /* ignore a dropped frame */
        }
      }
    }, 600);
    return () => window.clearInterval(id);
  }, [ready]);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as TorchConstraint] });
      setTorchOn(next);
    } catch {
      setTorchOk(false);
    }
  }, [torchOn]);

  function shoot() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    setFlash((f) => f + 1);
    onImage(captureVideo(v, BOX_ASPECT));
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      onImage(await fileToCanvas(f));
    } catch {
      setError("Couldn't read that photo. Try a JPEG or PNG.");
    }
  }

  const g = GUIDE_RECT;
  return (
    <div className="space-y-3">
      <div className="flex gap-2" aria-label="Steps">
        {["1 · Front", "2 · Back"].map((s) => (
          <span key={s} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${s === stepLabel ? "border-gc-gold bg-gc-gold text-gc-bg" : "border-gc-border text-gc-muted"}`}>{s}</span>
        ))}
      </div>

      <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-gc-border bg-black" style={{ aspectRatio: `${BOX_ASPECT}` }}>
        <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 size-full object-cover" aria-label="Camera preview" />
        {/* guide frame, corner brackets, centre crosshair */}
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <mask id="gc-guide-mask">
              <rect width="100" height="100" fill="white" />
              <rect x={g.left * 100} y={g.top * 100} width={(g.right - g.left) * 100} height={(g.bottom - g.top) * 100} rx="3" fill="black" />
            </mask>
          </defs>
          <rect width="100" height="100" fill="rgba(0,0,0,0.45)" mask="url(#gc-guide-mask)" />
          <rect x={g.left * 100} y={g.top * 100} width={(g.right - g.left) * 100} height={(g.bottom - g.top) * 100} rx="3" fill="none" stroke="rgba(230,237,243,0.5)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
          {[
            [g.left, g.top, 1, 1],
            [g.right, g.top, -1, 1],
            [g.left, g.bottom, 1, -1],
            [g.right, g.bottom, -1, -1],
          ].map(([x, y, dx, dy], i) => (
            <path key={i} d={`M ${x! * 100} ${y! * 100 + dy! * 7} L ${x! * 100} ${y! * 100} L ${x! * 100 + dx! * 9} ${y! * 100}`} fill="none" stroke="#F2B544" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ))}
          <path d="M 47 50 H 53 M 50 47.5 V 52.5" stroke="#F2B544" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {flash > 0 && <div key={flash} className="gc-flash pointer-events-none absolute inset-0 bg-white" aria-hidden />}
        <p role="status" aria-live="polite" className="absolute inset-x-3 bottom-3 rounded-xl bg-black/65 px-3 py-2 text-center text-sm text-gc-text">
          {error ?? helper}
        </p>
      </div>

      <ul className="flex flex-wrap justify-center gap-2 text-xs text-gc-muted" aria-label="Tips">
        {TIPS.map((t) => (
          <li key={t} className="rounded-full border border-gc-border px-3 py-1">{t}</li>
        ))}
      </ul>

      <div className="mx-auto flex max-w-md items-center justify-between gap-3">
        <GcButton variant="secondary" onClick={() => fileRef.current?.click()} aria-label="Upload photo from gallery" className="w-28 px-3">
          <ImageUp />Upload
        </GcButton>
        <button
          type="button"
          onClick={shoot}
          disabled={!ready}
          aria-label="Take photo"
          className="grid size-20 place-items-center rounded-full border-4 border-gc-text/80 bg-gc-gold text-gc-bg transition-transform active:scale-95 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-gc-blue"
        >
          <Camera className="size-8" />
        </button>
        {torchOk ? (
          <GcButton variant="secondary" onClick={toggleTorch} aria-label={torchOn ? "Turn flash off" : "Turn flash on"} aria-pressed={torchOn} className="w-28 px-3">
            {torchOn ? <FlashlightOff /> : <Flashlight />}Flash
          </GcButton>
        ) : onSkip ? (
          <GcButton variant="ghost" onClick={onSkip} className="w-28 px-3"><SkipForward />Skip</GcButton>
        ) : (
          <span className="w-28" />
        )}
      </div>
      {torchOk && onSkip && (
        <div className="text-center">
          <GcButton variant="ghost" onClick={onSkip}><SkipForward />Skip the back photo</GcButton>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} aria-hidden tabIndex={-1} />
    </div>
  );
}
