import { GRADE_CHECK } from "@/config/grade-check";
import type { GrayImage } from "@/lib/grading/image-quality";
import { rgbaToGray } from "@/lib/grading/edge-detect";

/** Browser-only helpers for photos. Re-encoding through a canvas also drops EXIF/GPS. */

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) throw new Error("Canvas isn't available in this browser.");
  return x;
}

/** Loads a gallery/camera file, applying its EXIF rotation, scaled to maxSide. */
export async function fileToCanvas(file: File, maxSide: number = GRADE_CHECK.maxImageSide): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = canvas(bmp.width * scale, bmp.height * scale);
  ctx2d(c).drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

/** Grabs exactly what the user sees in an object-cover video box of the given aspect (w/h). */
export function captureVideo(video: HTMLVideoElement, boxAspect: number, maxSide: number = GRADE_CHECK.maxImageSide): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  let sw = vw;
  let sh = vw / boxAspect;
  if (sh > vh) {
    sh = vh;
    sw = vh * boxAspect;
  }
  const sx = (vw - sw) / 2;
  const sy = (vh - sh) / 2;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const c = canvas(sw * scale, sh * scale);
  ctx2d(c).drawImage(video, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

export function toJpegDataUrl(c: HTMLCanvasElement, quality = 0.85): string {
  return c.toDataURL("image/jpeg", quality);
}

/** Small grayscale copy for edge detection and live helper messages. */
export function grayOf(src: HTMLCanvasElement | HTMLVideoElement, width = 256, boxAspect?: number): GrayImage {
  const sw = src instanceof HTMLVideoElement ? src.videoWidth : src.width;
  const sh = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
  let cw = sw;
  let ch = sh;
  if (boxAspect) {
    ch = sw / boxAspect;
    if (ch > sh) {
      ch = sh;
      cw = sh * boxAspect;
    }
  }
  const h = Math.max(1, Math.round((width * ch) / Math.max(1, cw)));
  const c = canvas(width, h);
  const x = ctx2d(c);
  x.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, width, h);
  const d = x.getImageData(0, 0, width, h);
  return rgbaToGray(d.data, width, h);
}
