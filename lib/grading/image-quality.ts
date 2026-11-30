import { GRADE_CHECK } from "@/config/grade-check";

/** 8-bit grayscale image, row-major. */
export interface GrayImage {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

/** Pixel read that satisfies noUncheckedIndexedAccess. */
export const px = (a: ArrayLike<number>, i: number): number => a[i] ?? 0;

export type PhotoIssue = "glare" | "blurry" | "too_dark";

/** Share of pixels that are blown-out white (glare / sleeve reflections). */
export function glareFraction(img: GrayImage, threshold: number = GRADE_CHECK.glareLevel): number {
  let n = 0;
  for (let i = 0; i < img.data.length; i++) if (px(img.data, i) >= threshold) n++;
  return img.data.length ? n / img.data.length : 0;
}

/** Variance of the Laplacian: low = blurry. */
export function laplacianVariance(img: GrayImage): number {
  const { data, width: w, height: h } = img;
  if (w < 3 || h < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = px(data, i - w) + px(data, i + w) + px(data, i - 1) + px(data, i + 1) - 4 * px(data, i);
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export function meanBrightness(img: GrayImage): number {
  let s = 0;
  for (let i = 0; i < img.data.length; i++) s += px(img.data, i);
  return img.data.length ? s / img.data.length : 0;
}

/** Cheap local checks before any AI call. Returns the first problem found, or null. */
export function assessPhoto(img: GrayImage): PhotoIssue | null {
  if (meanBrightness(img) < 25) return "too_dark";
  if (glareFraction(img) > GRADE_CHECK.glareMaxFraction) return "glare";
  if (laplacianVariance(img) < GRADE_CHECK.blurMinVariance) return "blurry";
  return null;
}

export const PHOTO_ISSUE_MESSAGE: Record<PhotoIssue | "poor", string> = {
  glare: "Glare detected. Take the card out of its sleeve, tilt it away from the light and retake.",
  blurry: "That photo is blurry. Hold steady (or rest your elbows) and retake.",
  too_dark: "That photo is too dark. Move to softer, brighter light and retake.",
  poor: "We couldn't see the card clearly enough to judge it. Retake on a plain dark background in even light.",
};
