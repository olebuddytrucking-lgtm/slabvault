import { centeringCap, computeCentering, type CardHandles } from "@/lib/grading/centering";
import { combineGrade } from "@/lib/grading/combine";
import { PHOTO_ISSUE_MESSAGE, type PhotoIssue } from "@/lib/grading/image-quality";
import { computeMoney } from "@/lib/grading/money";
import { monthStartUtc, quotaFor, type QuotaState } from "@/lib/grading/quota";
import type { VisionResult } from "@/lib/grading/vision-schema";
import type { GradeCheck, GradeCheckInsert, GradedValues, Tier } from "@/types/database";

export interface CheckPhoto {
  /** JPEG bytes already sanitised (EXIF stripped) by the server. */
  bytes: Uint8Array;
  handles: CardHandles;
}

export interface CheckInput {
  userId: string;
  front: CheckPhoto;
  back: CheckPhoto | null;
  card: { name: string; year: number | null; setName: string | null; cardNumber: string | null };
  rawValue: number;
  gradedValues: GradedValues;
  fee: number;
  shipping: number;
}

export class VisionUnavailableError extends Error {
  constructor(message = "Grade Check is warming up. Please try again a little later.") {
    super(message);
    this.name = "VisionUnavailableError";
  }
}

/** Everything with side effects is injected, so the flow is unit-testable. */
export interface CheckDeps {
  getTier(): Promise<Tier>;
  countChecksSince(sinceIso: string): Promise<number>;
  /** Local photo check (glare / blur / dark) — no AI cost. */
  assessPhoto(bytes: Uint8Array): Promise<PhotoIssue | null>;
  vision(front: CheckPhoto, back: CheckPhoto | null): Promise<VisionResult>;
  /** Saves photos and returns their storage paths. Skipped in demo runs (persist=false). */
  savePhotos(front: Uint8Array, back: Uint8Array | null): Promise<{ front: string | null; back: string | null }>;
  insert(row: GradeCheckInsert): Promise<GradeCheck>;
  now(): Date;
  /** false = demo/preview run: nothing stored, no quota used. */
  persist: boolean;
}

export type CheckOutcome =
  | { ok: true; check: GradeCheck; quota: QuotaState }
  | { ok: false; code: "QUOTA"; message: string; quota: QuotaState }
  | { ok: false; code: "RETAKE"; message: string; side: "front" | "back"; issue: PhotoIssue | "poor" }
  | { ok: false; code: "WARMING_UP"; message: string };

/**
 * One Grade Check, server side. Order matters:
 * 1) quota (before any upload or AI spend)  2) local photo checks  3) vision
 * 4) centering + combine + money  5) store photos + row.
 * Retakes never consume a free check (nothing is inserted).
 */
export async function runGradeCheck(input: CheckInput, deps: CheckDeps): Promise<CheckOutcome> {
  const tier = await deps.getTier();
  let quota = quotaFor(tier, 0);
  if (deps.persist) {
    const used = await deps.countChecksSince(monthStartUtc(deps.now()).toISOString());
    quota = quotaFor(tier, used);
    if (!quota.allowed) {
      return { ok: false, code: "QUOTA", message: `You've used all ${quota.limit} free Grade Checks this month. Upgrade to Pro for unlimited checks.`, quota };
    }
  }

  for (const side of ["front", "back"] as const) {
    const photo = side === "front" ? input.front : input.back;
    if (!photo) continue;
    const issue = await deps.assessPhoto(photo.bytes);
    if (issue) return { ok: false, code: "RETAKE", message: PHOTO_ISSUE_MESSAGE[issue], side, issue };
  }

  let vision: VisionResult;
  try {
    vision = await deps.vision(input.front, input.back);
  } catch (err) {
    if (err instanceof VisionUnavailableError) return { ok: false, code: "WARMING_UP", message: err.message };
    throw err;
  }
  if (vision.glare_detected) return { ok: false, code: "RETAKE", message: PHOTO_ISSUE_MESSAGE.glare, side: "front", issue: "glare" };
  if (vision.image_quality === "poor") return { ok: false, code: "RETAKE", message: PHOTO_ISSUE_MESSAGE.poor, side: "front", issue: "poor" };

  const front = computeCentering(input.front.handles, "front");
  const back = input.back ? computeCentering(input.back.handles, "back") : null;
  const estimate = combineGrade({
    centeringCap: centeringCap(front, back),
    corners: vision.corners.score,
    edges: vision.edges.score,
    surface: vision.surface.score,
    imageQuality: vision.image_quality,
    hasBack: Boolean(input.back),
  });
  const money = computeMoney({
    distribution: estimate.distribution,
    confidence: estimate.confidence,
    rawValue: input.rawValue,
    gradedValues: input.gradedValues,
    fee: input.fee,
    shipping: input.shipping,
  });

  const paths = deps.persist ? await deps.savePhotos(input.front.bytes, input.back?.bytes ?? null) : { front: null, back: null };
  const row: GradeCheckInsert = {
    user_id: input.userId,
    card_name: input.card.name.trim() || "Untitled card",
    year: input.card.year,
    set_name: input.card.setName,
    card_number: input.card.cardNumber,
    front_image_path: paths.front,
    back_image_path: paths.back,
    centering_front: front,
    centering_back: back,
    corners: vision.corners,
    edges: vision.edges,
    surface: vision.surface,
    grade_distribution: estimate.distribution,
    confidence: estimate.confidence,
    raw_value: input.rawValue,
    graded_values: input.gradedValues,
    fee: input.fee,
    shipping: input.shipping,
    expected_value: money.expectedValue,
    gain: money.gain,
    verdict: money.verdict,
  };
  if (!deps.persist) {
    const check: GradeCheck = { ...row, id: "preview", status: "checked", is_public: false, created_at: deps.now().toISOString() };
    return { ok: true, check, quota };
  }
  const check = await deps.insert(row);
  return { ok: true, check, quota: quotaFor(tier, quota.used + 1) };
}
