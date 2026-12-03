// Pure: turn what the camera read off a slab label into a cert number. Never calls a grader.
//  - PSA front/back barcode = the cert number only (Code 128 today; older labels use ITF,
//    which zero-pads to an even digit count, e.g. "05510232").
//  - PSA back QR = a cert URL like https://www.psacard.com/cert/12345678/
//  - No grade, name or price is in any of these codes.
import { parseCertInput } from "@/lib/cert-parse";
import type { Grader } from "@/types/database";

export type ScanFormat = "code_128" | "itf" | "qr_code" | "code_39" | string;

export type ScanResult =
  | {
      ok: true;
      certNumber: string;
      /** Grader named by the code itself (a grader's cert URL). The user still taps to confirm. */
      graderHint: Grader | null;
      /** Ask "We read X. Is the cert Y?" before using it. */
      confirm: { read: string; suggested: string } | null;
      /** e.g. a QR that points somewhere unexpected: ask the user to check the printed number. */
      checkPrinted: boolean;
    }
  | { ok: false; error: string };

export const SCAN_FORMATS = ["code_128", "itf", "qr_code", "code_39"] as const;

const MIN = 6;
const MAX = 12;

export function certFromScan(rawValue: string, format: ScanFormat): ScanResult {
  const raw = (rawValue ?? "").trim();
  if (!raw) return { ok: false, error: "We couldn't read that code. Try again or type the cert number." };

  if (/^https?:\/\//i.test(raw) || /\.(com|org|net)\//i.test(raw)) {
    const parsed = parseCertInput(raw, "PSA");
    if (parsed.ok && parsed.graderDetected) {
      // Anything after the number other than a slash (e.g. "/psa" or "?x=") → ask the user to check.
      const tail = raw.split(parsed.certNumber)[1] ?? "";
      const checkPrinted = /[a-z]/i.test(tail.replace(/^\/?$/, ""));
      return { ok: true, certNumber: parsed.certNumber, graderHint: parsed.grader, confirm: null, checkPrinted };
    }
    return { ok: false, error: "That QR code isn't a grader's cert link. Scan the barcode instead, or type the cert number." };
  }

  const compact = raw.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(compact)) {
    return { ok: false, error: "That code isn't a cert number. Scan the barcode on the slab label, or type the number." };
  }
  if (/^0+$/.test(compact)) return { ok: false, error: "That code is all zeros. Try again or type the cert number." };

  if (format === "itf" && compact.startsWith("0") && compact.length % 2 === 0) {
    const stripped = compact.replace(/^0+/, "");
    if (stripped.length >= MIN && stripped.length <= MAX) {
      return { ok: true, certNumber: stripped, graderHint: null, confirm: { read: compact, suggested: stripped }, checkPrinted: false };
    }
  }

  if (compact.length < MIN || compact.length > MAX) {
    return { ok: false, error: `We read ${compact.length} digits, which doesn't look like a cert number. Try again or type it.` };
  }
  return { ok: true, certNumber: compact, graderHint: null, confirm: null, checkPrinted: false };
}
