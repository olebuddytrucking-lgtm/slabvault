import type { CardHandles, EdgeRect } from "@/lib/grading/centering";
import { px, type GrayImage } from "@/lib/grading/image-quality";

/** Where the camera guide frame sits (fractions); used when detection is unsure. */
export const GUIDE_RECT: EdgeRect = { left: 0.08, top: 0.06, right: 0.92, bottom: 0.94 };
const DEFAULT_INSET = 0.055;

export function defaultHandles(outer: EdgeRect = GUIDE_RECT): CardHandles {
  const w = outer.right - outer.left;
  const h = outer.bottom - outer.top;
  return {
    outer,
    inner: { left: outer.left + w * DEFAULT_INSET, right: outer.right - w * DEFAULT_INSET, top: outer.top + h * DEFAULT_INSET * 0.75, bottom: outer.bottom - h * DEFAULT_INSET * 0.75 },
  };
}

/** Column and row edge strength (sum of absolute neighbour differences). */
function profiles(img: GrayImage): { cols: Float64Array; rows: Float64Array } {
  const { data, width: w, height: h } = img;
  const cols = new Float64Array(w);
  const rows = new Float64Array(h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      cols[x] = px(cols, x) + Math.abs(px(data, i + 1) - px(data, i - 1));
      rows[y] = px(rows, y) + Math.abs(px(data, i + w) - px(data, i - w));
    }
  }
  for (let x = 0; x < w; x++) cols[x] = px(cols, x) / h;
  for (let y = 0; y < h; y++) rows[y] = px(rows, y) / w;
  return { cols, rows };
}

function argmaxIn(arr: Float64Array, from: number, to: number): { idx: number; val: number } {
  const a = Math.max(0, Math.min(arr.length - 1, Math.round(from)));
  const b = Math.max(0, Math.min(arr.length - 1, Math.round(to)));
  let idx = a;
  let val = -1;
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
    if (px(arr, i) > val) {
      val = px(arr, i);
      idx = i;
    }
  }
  return { idx, val };
}

function meanOf(arr: Float64Array): number {
  let s = 0;
  for (const v of arr) s += v;
  return arr.length ? s / arr.length : 0;
}

/**
 * Pre-fills the 8 handles from a photo: strongest edges near each side are the
 * card's outer edge, the next strong edge just inside is the print border.
 * Falls back to the guide frame when edges are weak. The user fine-tunes.
 */
export function detectHandles(img: GrayImage): CardHandles {
  const { width: w, height: h } = img;
  if (w < 20 || h < 20) return defaultHandles();
  const { cols, rows } = profiles(img);
  const cMean = meanOf(cols);
  const rMean = meanOf(rows);
  const strong = (v: number, m: number) => v > m * 2.2;

  const L = argmaxIn(cols, w * 0.01, w * 0.3);
  const R = argmaxIn(cols, w * 0.7, w * 0.99);
  const T = argmaxIn(rows, h * 0.01, h * 0.3);
  const B = argmaxIn(rows, h * 0.7, h * 0.99);
  if (![strong(L.val, cMean), strong(R.val, cMean), strong(T.val, rMean), strong(B.val, rMean)].every(Boolean)) return defaultHandles();

  const cw = R.idx - L.idx;
  const ch = B.idx - T.idx;
  if (cw < w * 0.3 || ch < h * 0.3) return defaultHandles();
  const minGapX = Math.max(2, cw * 0.015);
  const minGapY = Math.max(2, ch * 0.015);
  const iL = argmaxIn(cols, L.idx + minGapX, L.idx + cw * 0.2);
  const iR = argmaxIn(cols, R.idx - cw * 0.2, R.idx - minGapX);
  const iT = argmaxIn(rows, T.idx + minGapY, T.idx + ch * 0.2);
  const iB = argmaxIn(rows, B.idx - ch * 0.2, B.idx - minGapY);

  const outer: EdgeRect = { left: L.idx / w, right: R.idx / w, top: T.idx / h, bottom: B.idx / h };
  const fallback = defaultHandles(outer).inner;
  const ok = (v: number, m: number) => v > m * 1.4;
  return {
    outer,
    inner: {
      left: ok(iL.val, cMean) ? iL.idx / w : fallback.left,
      right: ok(iR.val, cMean) ? iR.idx / w : fallback.right,
      top: ok(iT.val, rMean) ? iT.idx / h : fallback.top,
      bottom: ok(iB.val, rMean) ? iB.idx / h : fallback.bottom,
    },
  };
}

/** Converts RGBA canvas pixels to grayscale. */
export function rgbaToGray(rgba: Uint8ClampedArray, width: number, height: number): GrayImage {
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (px(rgba, i) * 299 + px(rgba, i + 1) * 587 + px(rgba, i + 2) * 114) / 1000;
  return { data: out, width, height };
}
