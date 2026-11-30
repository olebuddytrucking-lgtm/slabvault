import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { GRADE_CHECK } from "@/config/grade-check";
import { normalizeHandles, type CardHandles } from "@/lib/grading/centering";
import { assessPhoto, laplacianVariance, meanBrightness, type GrayImage, type PhotoIssue } from "@/lib/grading/image-quality";
import { monthStartUtc, quotaFor, type QuotaState } from "@/lib/grading/quota";
import { VisionUnavailableError, type CheckDeps, type CheckPhoto } from "@/lib/grading/run-check";
import type { VisionResult } from "@/lib/grading/vision-schema";
import { analyzeCardImages, isVisionConfigured } from "@/lib/vision";
import type { DataStore } from "@/lib/data/store";
import { StoreError } from "@/lib/data/store";
import { demoGradeChecks } from "@/lib/data/grade-demo";
import type { GradeCheck, Tier, UserGradeSettings } from "@/types/database";

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

/** data:image/...;base64,... → bytes (rejects non-images and oversize uploads). */
export function decodeImageDataUrl(dataUrl: string): Buffer {
  const m = /^data:image\/(jpeg|jpg|png|webp|heic|heif);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m?.[2]) throw new StoreError("Please send a JPEG, PNG or WebP photo.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > MAX_UPLOAD_BYTES) throw new StoreError("That photo is too large. Please retake it.");
  return buf;
}

/**
 * Re-encodes the photo: applies EXIF rotation, then writes a fresh JPEG.
 * sharp drops ALL metadata (EXIF, GPS/location, camera info) unless asked to keep it.
 */
export async function sanitizePhoto(input: Buffer): Promise<Buffer> {
  return sharp(input, { failOn: "error" })
    .rotate()
    .resize({ width: GRADE_CHECK.maxImageSide, height: GRADE_CHECK.maxImageSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/** Crops to the card's outer edge (plus a little margin) so the model only sees the card. */
export async function cropToCard(jpeg: Buffer, handles: CardHandles): Promise<Buffer> {
  const meta = await sharp(jpeg).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) return jpeg;
  const { outer } = normalizeHandles(handles);
  const m = 0.015;
  const left = Math.max(0, Math.floor((outer.left - m) * w));
  const top = Math.max(0, Math.floor((outer.top - m) * h));
  const right = Math.min(w, Math.ceil((outer.right + m) * w));
  const bottom = Math.min(h, Math.ceil((outer.bottom + m) * h));
  if (right - left < 50 || bottom - top < 50) return jpeg;
  return sharp(jpeg).extract({ left, top, width: right - left, height: bottom - top }).jpeg({ quality: 88 }).toBuffer();
}

async function toGray(jpeg: Uint8Array, width = 256): Promise<GrayImage> {
  const { data, info } = await sharp(jpeg).greyscale().resize({ width }).raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}

export async function checkPhotoLocally(jpeg: Uint8Array): Promise<PhotoIssue | null> {
  return assessPhoto(await toGray(jpeg));
}

/**
 * Demo / preview stand-in for the vision model: deterministic scores from photo
 * sharpness and exposure. Clearly labelled in the UI; never stored; no AI cost.
 */
export async function demoVision(front: CheckPhoto): Promise<VisionResult> {
  const g = await toGray(front.bytes);
  const sharpness = Math.min(1, laplacianVariance(g) / 900);
  const exposure = 1 - Math.min(1, Math.abs(meanBrightness(g) - 120) / 120);
  const base = 7.5 + sharpness * 1.5 + exposure * 0.5;
  const r = (n: number) => Math.round(Math.min(10, n) * 2) / 2;
  return {
    corners: { score: r(base), notes: "Demo score (sample, not from a real grading model)." },
    edges: { score: r(base + 0.5), notes: "Demo score (sample, not from a real grading model)." },
    surface: { score: r(base - 0.5), notes: "Demo score (sample, not from a real grading model)." },
    glare_detected: false,
    image_quality: sharpness > 0.15 ? "good" : "fair",
  };
}

/** Real server deps for runGradeCheck, bound to one signed-in user's store. */
export function serverDeps(store: DataStore, userId: string, email: string | null): CheckDeps {
  const id = randomUUID();
  return {
    persist: true,
    now: () => new Date(),
    getTier: async () => (await store.getProfile(userId, email)).tier,
    countChecksSince: (sinceIso) => store.countGradeChecksSince(userId, sinceIso),
    assessPhoto: checkPhotoLocally,
    vision: async (front, back) => {
      if (!isVisionConfigured()) throw new VisionUnavailableError();
      const [f, b] = await Promise.all([cropToCard(Buffer.from(front.bytes), front.handles), back ? cropToCard(Buffer.from(back.bytes), back.handles) : Promise.resolve(null)]);
      return analyzeCardImages(f, b);
    },
    savePhotos: async (front, back) => {
      const frontPath = `${userId}/${id}-front.jpg`;
      await store.uploadGradeImage(userId, frontPath, front, "image/jpeg");
      let backPath: string | null = null;
      if (back) {
        backPath = `${userId}/${id}-back.jpg`;
        await store.uploadGradeImage(userId, backPath, back, "image/jpeg");
      }
      return { front: frontPath, back: backPath };
    },
    insert: (row) => store.insertGradeCheck({ ...row, id }),
  };
}

/** Demo deps: nothing stored, no quota, demo scores. Used when signed out or before setup. */
export function demoDeps(): CheckDeps {
  return {
    persist: false,
    now: () => new Date(),
    getTier: async () => "free",
    countChecksSince: async () => 0,
    assessPhoto: checkPhotoLocally,
    vision: (front) => demoVision(front),
    savePhotos: async () => ({ front: null, back: null }),
    insert: async () => {
      throw new Error("Demo checks are never stored.");
    },
  };
}

export interface GradeHomeData {
  tier: Tier;
  quota: QuotaState;
  checks: GradeCheck[];
  imageUrls: Record<string, string>;
  settings: UserGradeSettings;
  visionReady: boolean;
  /** Migration 004 not run yet → show demo checks and use demo analysis. */
  setupPending: boolean;
}

export function defaultSettings(userId: string): UserGradeSettings {
  return { user_id: userId, default_fee: GRADE_CHECK.defaultFee, default_shipping: GRADE_CHECK.defaultShipping, graded_value_defaults: {} };
}

export async function loadGradeHome(store: DataStore, userId: string, email: string | null): Promise<GradeHomeData> {
  const profile = await store.getProfile(userId, email);
  try {
    const [checks, used, settings] = await Promise.all([
      store.listGradeChecks(userId, 50),
      store.countGradeChecksSince(userId, monthStartUtc().toISOString()),
      store.getGradeSettings(userId),
    ]);
    const paths = checks.map((c) => c.front_image_path).filter((p): p is string => Boolean(p));
    return {
      tier: profile.tier,
      quota: quotaFor(profile.tier, used),
      checks,
      imageUrls: await store.gradeImageUrls(paths),
      settings: settings ?? defaultSettings(userId),
      visionReady: isVisionConfigured(),
      setupPending: false,
    };
  } catch (err) {
    if (!(err instanceof StoreError && err.code === "GC_SETUP")) throw err;
    return { ...demoHome(userId), tier: profile.tier, quota: quotaFor(profile.tier, 0) };
  }
}

/** Public demo home (signed out, or database not set up yet). */
export function demoHome(userId = "demo"): GradeHomeData {
  const checks = demoGradeChecks(userId);
  return {
    tier: "free",
    quota: quotaFor("free", 0),
    checks,
    imageUrls: {},
    settings: defaultSettings(userId),
    visionReady: isVisionConfigured(),
    setupPending: true,
  };
}
