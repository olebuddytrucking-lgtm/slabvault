import "server-only";
import { parseVisionJson, VISION_SYSTEM_PROMPT, type VisionResult } from "@/lib/grading/vision-schema";
import { VisionUnavailableError } from "@/lib/grading/run-check";

/**
 * The ONE vision adapter. Provider = Vercel AI Gateway (OpenAI-compatible API).
 * Swap providers by changing this file and/or the env vars below. Keys are
 * server-side only (no NEXT_PUBLIC_ prefix) and never reach the browser.
 *
 *   AI_GATEWAY_API_KEY   gateway key (required)
 *   GRADE_CHECK_MODEL    e.g. "google/gemini-2.5-flash" (required)
 *   AI_GATEWAY_BASE_URL  optional, defaults to https://ai-gateway.vercel.sh/v1
 */
function config() {
  const key = process.env.AI_GATEWAY_API_KEY?.trim();
  const model = process.env.GRADE_CHECK_MODEL?.trim();
  const base = (process.env.AI_GATEWAY_BASE_URL?.trim() || "https://ai-gateway.vercel.sh/v1").replace(/\/$/, "");
  return key && model ? { key, model, base } : null;
}

export const isVisionConfigured = () => config() !== null;

const toDataUrl = (bytes: Uint8Array) => `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;

interface ChatResponse {
  choices?: { message?: { content?: string | null } }[];
  error?: { message?: string };
}

async function callOnce(cfg: NonNullable<ReturnType<typeof config>>, front: Uint8Array, back: Uint8Array | null, nudge: string | null): Promise<string> {
  const content: ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] = [
    { type: "text", text: back ? "Photo 1 is the FRONT, photo 2 is the BACK." : "Only the FRONT photo is available." },
    { type: "image_url", image_url: { url: toDataUrl(front) } },
  ];
  if (back) content.push({ type: "image_url", image_url: { url: toDataUrl(back) } });
  if (nudge) content.push({ type: "text", text: nudge });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45_000);
  try {
    const res = await fetch(`${cfg.base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        max_tokens: 600,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: VISION_SYSTEM_PROMPT },
          { role: "user", content },
        ],
      }),
      signal: ctrl.signal,
    });
    const body = (await res.json().catch(() => ({}))) as ChatResponse;
    if (res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429) {
      console.error(`[vision] gateway ${res.status}: ${body.error?.message ?? ""}`);
      throw new VisionUnavailableError();
    }
    if (!res.ok) throw new Error(`Vision request failed (${res.status}): ${body.error?.message ?? "unknown error"}`);
    return body.choices?.[0]?.message?.content ?? "";
  } finally {
    clearTimeout(timer);
  }
}

/** Corners / edges / surface from the cropped photos. Strict JSON, validated with zod, retried once. */
export async function analyzeCardImages(front: Uint8Array, back: Uint8Array | null): Promise<VisionResult> {
  const cfg = config();
  if (!cfg) throw new VisionUnavailableError();
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await callOnce(cfg, front, back, attempt === 0 ? null : `Your last reply was invalid (${lastError}). Reply with the JSON object only.`);
    const parsed = parseVisionJson(text);
    if (parsed.ok) return parsed.data;
    lastError = parsed.error;
    console.warn(`[vision] invalid JSON (attempt ${attempt + 1}): ${lastError}`);
  }
  throw new Error("The grading model returned an unreadable answer twice. Please try again.");
}
