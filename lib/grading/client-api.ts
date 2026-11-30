import type { CardHandles } from "@/lib/grading/centering";
import type { QuotaState } from "@/lib/grading/quota";
import type { GradeCheck, GradedValues } from "@/types/database";

export interface AnalyzePayload {
  demo?: boolean;
  front: { image: string; handles: CardHandles };
  back: { image: string; handles: CardHandles } | null;
  card: { name: string; year: number | null; setName: string | null; cardNumber: string | null };
  rawValue: number;
  gradedValues: GradedValues;
  fee: number;
  shipping: number;
}

export type AnalyzeResponse =
  | { ok: true; check: GradeCheck; quota: QuotaState; demo: boolean }
  | { ok: false; code: "QUOTA"; message: string; demo?: boolean }
  | { ok: false; code: "RETAKE"; message: string; side: "front" | "back"; demo?: boolean }
  | { ok: false; code: "WARMING_UP" | "INVALID" | "RATE" | "ERROR"; message: string; demo?: boolean };

export async function analyzeCard(payload: AnalyzePayload): Promise<AnalyzeResponse> {
  try {
    const res = await fetch("/api/grade-check/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = (await res.json().catch(() => null)) as AnalyzeResponse | null;
    return data ?? { ok: false, code: "ERROR", message: `Server error (${res.status}). Please try again.` };
  } catch {
    return { ok: false, code: "ERROR", message: "No connection. Check your signal and try again." };
  }
}
