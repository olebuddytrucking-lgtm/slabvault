import { z } from "zod";

const Factor = z.object({
  score: z.coerce.number().min(1).max(10),
  notes: z.string().max(400).default(""),
});

/** The strict JSON the vision model must return. */
export const VisionResultSchema = z.object({
  corners: Factor,
  edges: Factor,
  surface: Factor,
  glare_detected: z.boolean(),
  image_quality: z.enum(["good", "fair", "poor"]),
});
export type VisionResult = z.infer<typeof VisionResultSchema>;

/** Pulls the first JSON object out of a model reply (tolerates ```json fences) and validates it. */
export function parseVisionJson(text: string): { ok: true; data: VisionResult } | { ok: false; error: string } {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, error: "No JSON object in reply" };
  let raw: unknown;
  try {
    raw = JSON.parse(cleaned.slice(start, end + 1));
  } catch (err) {
    return { ok: false, error: `Bad JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const parsed = VisionResultSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: true, data: parsed.data };
}

export const VISION_SYSTEM_PROMPT = `You are a careful trading-card condition grader. You receive photos of ONE raw (ungraded) card: the front, and sometimes the back. Centering is measured separately; do NOT judge centering.
Judge only corners, edges and surface on a PSA-style 1-10 scale (decimals allowed, e.g. 8.5). Be conservative: only give 10 when flawless.
Set glare_detected true if reflections or sleeve glare hide part of the card. Set image_quality to "poor" if the card is blurry, too dark, cut off, or not a trading card.
Reply with STRICT JSON only, no prose, exactly this shape:
{"corners":{"score":number,"notes":string},"edges":{"score":number,"notes":string},"surface":{"score":number,"notes":string},"glare_detected":boolean,"image_quality":"good"|"fair"|"poor"}
Notes: one short plain-English sentence each (max 20 words).`;
