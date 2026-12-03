// Pure helpers for the insurance PDF (unit-tested; no server-only imports).

export type ReportValueBasis = "market" | "my_value" | "cost_basis";

export interface ReportItem {
  title: string;
  grader: string;
  grade: number;
  cert: string;
  location: string;
  value: number;
  cost: number;
  basis: ReportValueBasis;
}

export interface ReportTotals {
  count: number;
  value: number;
  cost: number;
  gain: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function reportTotals(items: Pick<ReportItem, "value" | "cost">[]): ReportTotals {
  let value = 0;
  let cost = 0;
  for (const it of items) {
    value += Number.isFinite(it.value) ? it.value : 0;
    cost += Number.isFinite(it.cost) ? it.cost : 0;
  }
  return { count: items.length, value: r2(value), cost: r2(cost), gain: r2(value - cost) };
}

export const BASIS_CODE: Record<ReportValueBasis, string> = { market: "M", my_value: "O", cost_basis: "C" };
export const BASIS_LEGEND = "Value basis: M = values you entered from recent sales, O = owner's own estimate, C = purchase price (no values entered yet).";

export function basisFromSource(source: string): ReportValueBasis {
  if (source === "my_value") return "my_value";
  if (source === "cost_basis") return "cost_basis";
  return "market";
}

const REPLACEMENTS: [RegExp, string][] = [
  [/[\u2018\u2019\u201A\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u2033]/g, '"'],
  [/[\u2013\u2014\u2212]/g, "-"],
  [/\u2026/g, "..."],
  [/\u00A0/g, " "],
  [/[\u2022\u00B7]/g, "-"],
];

/**
 * The PDF's built-in Helvetica only covers Latin-1-ish characters (WinAnsi).
 * Keep accented Latin letters (Pokémon), fold the rest to ASCII, drop anything else.
 */
export function pdfSafe(text: string | null | undefined): string {
  let s = String(text ?? "");
  for (const [re, rep] of REPLACEMENTS) s = s.replace(re, rep);
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x09 || code === 0x0a) out += " ";
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else if (code >= 0xa0 && code <= 0xff) out += ch;
    else {
      const folded = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
      out += [...folded].every((c) => (c.codePointAt(0) ?? 0) >= 0x20 && (c.codePointAt(0) ?? 0) <= 0x7e) ? folded : "";
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Owner name from the query string: printable, single-line, max 80 chars. */
export function sanitizeOwnerName(raw: string | null | undefined, fallback: string): string {
  const cleaned = pdfSafe(raw).slice(0, 80).trim();
  return cleaned || pdfSafe(fallback).slice(0, 80) || "Collection owner";
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "November 29, 2026" in the user's zone (UTC if the zone is missing/invalid). */
export function formatReportDate(date: Date, tz?: string | null): { long: string; iso: string } {
  const zone = isValidTimeZone(tz) ? tz : "UTC";
  const long = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "long", day: "numeric" }).format(date);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  return { long, iso: parts };
}

/** Shorten `text` with "..." until `measure(text) <= maxWidth`. */
export function fitText(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${text.slice(0, mid).trimEnd()}...`) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${text.slice(0, lo).trimEnd()}...` : "";
}

export function formatMoney(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatGradeLabel(grader: string, grade: number): string {
  if (!grade) return `${grader} Auth`;
  return `${grader} ${Number.isInteger(grade) ? grade.toFixed(0) : grade.toFixed(1)}`;
}
