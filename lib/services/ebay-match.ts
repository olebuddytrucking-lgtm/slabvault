// Pure listing-title matchers (no I/O) — shared by the eBay API client and unit tests.
import { formatGrade } from "@/lib/utils";
import type { CardSpec } from "@/types/database";

export const TITLE_JUNK = /\b(lot|reprint|rp|proxy|custom|digital|break|pick your|you pick|mystery|repack|raw|ungraded)\b/i;

/** Generational / honorific suffixes that are not a last name. */
const NAME_SUFFIXES = new Set(["ii", "iii", "iv", "jr", "sr", "jr.", "sr.", "the"]);

/**
 * Last significant token of a player / subject name.
 * "Victor Wembanyama" → "Wembanyama"
 * "Patrick Mahomes II" → "Mahomes"
 * "Charizard ex" → "Charizard" (falls through to last long token; "ex" is too short)
 */
export function subjectLastName(subjectName: string): string {
  const tokens = subjectName
    .split(/\s+/)
    .map((w) => w.replace(/[.,]/g, ""))
    .filter((w) => w.length > 2 && !NAME_SUFFIXES.has(w.toLowerCase()));
  return tokens[tokens.length - 1] ?? subjectName;
}

/** True when an eBay listing title looks like the same graded card, not a lot/reprint. */
export function titleMatchesSpec(
  title: string,
  spec: Pick<CardSpec, "grader" | "grade" | "subject_name" | "card_number">,
): boolean {
  if (TITLE_JUNK.test(title)) return false;
  const grade = formatGrade(spec.grade).replace(".", "\\.");
  const gradeRe = new RegExp(`\\b${spec.grader}\\s*-?\\s*${grade}(?![.\\d])`, "i");
  if (!gradeRe.test(title)) return false;
  const lastName = subjectLastName(spec.subject_name);
  if (!title.toLowerCase().includes(lastName.toLowerCase())) return false;
  if (spec.card_number) {
    const num = spec.card_number.replace(/[^a-z0-9]/gi, "").toLowerCase();
    const flat = title.replace(/[^a-z0-9]/gi, "").toLowerCase();
    if (num.length >= 2 && !flat.includes(num)) return false;
  }
  return true;
}
