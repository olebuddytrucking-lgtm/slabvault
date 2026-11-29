import "server-only";
import { placeholderSlabImage } from "@/lib/data/demo-catalog";
import { canonicalTitle, formatGrade } from "@/lib/utils";
import type { Category, CertLookupResult, Grader } from "@/types/database";

export interface ManualCardFields {
  certNumber: string;
  grader: Grader;
  category: Category;
  sportOrGame: string;
  year: number;
  brandSet: string;
  cardNumber: string;
  subjectName: string;
  variant: string;
  grade: number;
}

/** Builds the same lookup shape a PSA cert lookup returns, from typed-in details. */
export function buildManualLookup(f: ManualCardFields): CertLookupResult {
  const spec = {
    category: f.category,
    sport_or_game: f.sportOrGame || (f.category === "tcg" ? "TCG" : "Multi-Sport"),
    year: f.year || 0,
    brand_set: f.brandSet,
    card_number: f.cardNumber.replace(/^#/, ""),
    subject_name: f.subjectName,
    variant: f.variant || "Base",
    grader: f.grader,
    grade: f.grade,
    pop_count: null,
    pop_higher: null,
  };
  const title = canonicalTitle(spec);
  const hue = Math.abs([...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 360;
  return {
    certNumber: f.certNumber,
    grader: f.grader,
    spec,
    title,
    frontImageUrl: placeholderSlabImage(title, `${f.grader} ${formatGrade(f.grade)}`, "front", hue),
    backImageUrl: placeholderSlabImage(title, "", "back", hue),
    autographGrade: null,
    source: "manual",
  };
}
