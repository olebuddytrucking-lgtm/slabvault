"use client";
import { useMemo, useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { computeCentering, normalizeHandles, type CardHandles, type CardSide, type EdgeRect } from "@/lib/grading/centering";
import { GcButton } from "@/components/grade-check/ui";

type Ring = "outer" | "inner";
type Edge = keyof EdgeRect;
type HandleKey = `${Ring}.${Edge}`;

const EDGES: Edge[] = ["left", "right", "top", "bottom"];
const LABEL: Record<Edge, string> = { left: "left", right: "right", top: "top", bottom: "bottom" };

/**
 * Crop / confirm: 4 gold handles on the card's outer edge, 4 blue handles on the
 * inner print border. Pre-filled automatically; the user only fine-tunes.
 * Drag, or focus a handle and use the arrow keys. A loupe magnifies while dragging.
 */
export function CropAdjust({ imageUrl, aspect, initial, side, onConfirm, onRetake }: { imageUrl: string; aspect: number; initial: CardHandles; side: CardSide; onConfirm: (h: CardHandles) => void; onRetake: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<CardHandles>(initial);
  const [active, setActive] = useState<HandleKey | null>(null);
  const reading = useMemo(() => computeCentering(h, side), [h, side]);

  const set = (key: HandleKey, value: number) => {
    const [ring, edge] = key.split(".") as [Ring, Edge];
    setH((prev) => ({ ...prev, [ring]: { ...prev[ring], [edge]: Math.min(1, Math.max(0, value)) } }));
  };

  const posOf = (key: HandleKey): { x: number; y: number } => {
    const [ring, edge] = key.split(".") as [Ring, Edge];
    const r = h[ring];
    const along = ring === "outer" ? 0.32 : 0.68; // keep outer and inner handles apart
    if (edge === "left" || edge === "right") return { x: r[edge], y: r.top + (r.bottom - r.top) * along };
    return { x: r.left + (r.right - r.left) * along, y: r[edge] };
  };

  function onPointerMove(e: React.PointerEvent) {
    if (!active || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const [, edge] = active.split(".") as [Ring, Edge];
    if (edge === "left" || edge === "right") set(active, (e.clientX - rect.left) / rect.width);
    else set(active, (e.clientY - rect.top) / rect.height);
  }

  function onKey(key: HandleKey, e: React.KeyboardEvent) {
    const [ring, edge] = key.split(".") as [Ring, Edge];
    const step = e.shiftKey ? 0.01 : 0.002;
    const horiz = edge === "left" || edge === "right";
    const d = horiz ? (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0) : e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    if (!d) return;
    e.preventDefault();
    set(key, h[ring][edge] + d);
  }

  const loupe = active ? posOf(active) : null;
  const rectPath = (r: EdgeRect) => `${r.left * 100},${r.top * 100} ${r.right * 100},${r.top * 100} ${r.right * 100},${r.bottom * 100} ${r.left * 100},${r.bottom * 100}`;

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Line up the edges</h2>
        <p className="text-sm text-gc-muted">Drag the <span className="text-gc-gold">gold</span> handles to the card&apos;s outer edge and the <span className="text-gc-blue">blue</span> handles to the inner print border. We placed them for you; just fine-tune.</p>
      </div>
      <div
        ref={boxRef}
        className="relative mx-auto w-full max-w-md select-none overflow-visible rounded-2xl border border-gc-border bg-black"
        style={{ aspectRatio: `${aspect}`, touchAction: active ? "none" : "pan-y" }}
        onPointerMove={onPointerMove}
        onPointerUp={() => setActive(null)}
        onPointerCancel={() => setActive(null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt={`${side} of the card`} className="absolute inset-0 size-full rounded-2xl object-fill" draggable={false} />
        <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points={rectPath(h.outer)} fill="none" stroke="#F2B544" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <polygon points={rectPath(h.inner)} fill="none" stroke="#58A6FF" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {(["outer", "inner"] as Ring[]).flatMap((ring) =>
          EDGES.map((edge) => {
            const key: HandleKey = `${ring}.${edge}`;
            const p = posOf(key);
            return (
              <button
                key={key}
                type="button"
                aria-label={`${ring === "outer" ? "Card edge" : "Print border"} ${LABEL[edge]} handle. Use arrow keys to move.`}
                className="absolute grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, touchAction: "none" }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                  setActive(key);
                }}
                onPointerMove={onPointerMove}
                onPointerUp={() => setActive(null)}
                onKeyDown={(e) => onKey(key, e)}
              >
                <span className={`block size-5 rounded-full border-2 border-white shadow ${ring === "outer" ? "bg-gc-gold" : "bg-gc-blue"} ${active === key ? "scale-125" : ""}`} />
              </button>
            );
          }),
        )}
        {loupe && (
          <div
            aria-hidden
            className="pointer-events-none absolute size-28 -translate-x-1/2 overflow-hidden rounded-full border-2 border-gc-gold shadow-xl"
            style={{
              left: `${Math.min(80, Math.max(20, loupe.x * 100))}%`,
              top: `calc(${loupe.y * 100}% - 140px)`,
              backgroundImage: `url(${imageUrl})`,
              backgroundSize: "400% 400%",
              backgroundPosition: `${loupe.x * 100}% ${loupe.y * 100}%`,
            }}
          >
            <span className="absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gc-gold" />
          </div>
        )}
      </div>
      <p className="tabular text-center text-sm" aria-live="polite">
        Centering L/R <strong>{reading.lrLabel}</strong> · T/B <strong>{reading.tbLabel}</strong> → allows up to <strong className="text-gc-gold">PSA {reading.maxGrade}</strong>
      </p>
      <div className="mx-auto grid max-w-md grid-cols-2 gap-3">
        <GcButton variant="secondary" onClick={onRetake}><RotateCcw />Retake</GcButton>
        <GcButton onClick={() => onConfirm(normalizeHandles(h))}><Check />Looks right</GcButton>
      </div>
    </div>
  );
}
