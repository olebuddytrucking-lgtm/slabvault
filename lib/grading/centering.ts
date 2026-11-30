import { BACK_CENTERING, BACK_CENTERING_FLOOR, FRONT_CENTERING, FRONT_CENTERING_FLOOR, type CenteringStep } from "@/config/centering";
import type { CenteringReading } from "@/types/database";

/** Edges as fractions of the photo (0–1). */
export interface EdgeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The 8 handles: 4 on the card's outer edge, 4 on the inner print border. */
export interface CardHandles {
  outer: EdgeRect;
  inner: EdgeRect;
}

export type CardSide = "front" | "back";

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Splits two border widths into a whole-percent pair that sums to 100, e.g. [55, 45]. */
export function borderSplit(a: number, b: number): [number, number] {
  const x = Math.max(0, a);
  const y = Math.max(0, b);
  if (x + y <= 0) return [50, 50];
  const first = Math.round((x / (x + y)) * 100);
  return [first, 100 - first];
}

export function maxGradeFor(worstPct: number, table: CenteringStep[], floor: number): number {
  for (const step of table) if (worstPct <= step.worstPct) return step.maxGrade;
  return floor;
}

/** Keeps inner inside outer and edges ordered, so dragged handles can't produce nonsense. */
export function normalizeHandles(h: CardHandles): CardHandles {
  const o = {
    left: clamp01(Math.min(h.outer.left, h.outer.right)),
    right: clamp01(Math.max(h.outer.left, h.outer.right)),
    top: clamp01(Math.min(h.outer.top, h.outer.bottom)),
    bottom: clamp01(Math.max(h.outer.top, h.outer.bottom)),
  };
  const i = {
    left: Math.min(Math.max(h.inner.left, o.left), o.right),
    right: Math.max(Math.min(h.inner.right, o.right), o.left),
    top: Math.min(Math.max(h.inner.top, o.top), o.bottom),
    bottom: Math.max(Math.min(h.inner.bottom, o.bottom), o.top),
  };
  if (i.left > i.right) i.left = i.right = (i.left + i.right) / 2;
  if (i.top > i.bottom) i.top = i.bottom = (i.top + i.bottom) / 2;
  return { outer: o, inner: i };
}

export function computeCentering(handles: CardHandles, side: CardSide): CenteringReading {
  const { outer, inner } = normalizeHandles(handles);
  const lr = borderSplit(inner.left - outer.left, outer.right - inner.right);
  const tb = borderSplit(inner.top - outer.top, outer.bottom - inner.bottom);
  const worstPct = Math.max(lr[0], lr[1], tb[0], tb[1]);
  const maxGrade =
    side === "front"
      ? maxGradeFor(worstPct, FRONT_CENTERING, FRONT_CENTERING_FLOOR)
      : maxGradeFor(worstPct, BACK_CENTERING, BACK_CENTERING_FLOOR);
  return { lr, tb, lrLabel: `${lr[0]}/${lr[1]}`, tbLabel: `${tb[0]}/${tb[1]}`, worstPct, maxGrade };
}

/** Overall centering cap: the front's cap, lowered by the back's when a back photo exists. */
export function centeringCap(front: CenteringReading, back: CenteringReading | null): number {
  return back ? Math.min(front.maxGrade, back.maxGrade) : front.maxGrade;
}
