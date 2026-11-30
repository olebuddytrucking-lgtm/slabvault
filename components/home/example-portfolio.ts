/**
 * The one example portfolio used across the homepage: hero slabs, the dashboard preview and the OG image.
 * Generic made-up cards (no real card names, art or logos). Change it here and every place updates.
 */
export type ExampleLoc = "psa_vault" | "courtyard" | "ebay_vault" | "fanatics" | "physical";

export interface ExampleSlab {
  id: string;
  year: string;
  /** Full title as shown in the dashboard list. */
  title: string;
  /** Short name printed on the drawn slab label. */
  label: string;
  grader: "PSA" | "BGS" | "SGC" | "CGC";
  grade: string;
  value: number;
  cost: number;
  loc: ExampleLoc;
  /** Abstract gradient used as "card art" on drawn slabs. */
  gradient: string;
}

export const EXAMPLE_SLABS: ExampleSlab[] = [
  { id: "fire-dragon", year: "1999", title: "1999 Fire Dragon Holo 1st Ed.", label: "Fire Dragon", grader: "BGS", grade: "9.5", value: 2700, cost: 2180, loc: "physical", gradient: "linear-gradient(135deg,#ff8a4c 0%,#c2185b 45%,#3b1f6b 100%)" },
  { id: "rookie-phenom", year: "2023", title: "2023 Rookie Phenom Silver", label: "Rookie Phenom", grader: "PSA", grade: "10", value: 1450, cost: 950, loc: "psa_vault", gradient: "linear-gradient(140deg,#4fd1c5 0%,#2b6cb0 50%,#1a202c 100%)" },
  { id: "spark-fox", year: "2023", title: "2023 Spark Fox ex Special Art", label: "Spark Fox ex", grader: "PSA", grade: "10", value: 640, cost: 455, loc: "courtyard", gradient: "linear-gradient(135deg,#f687b3 0%,#805ad5 55%,#1a202c 100%)" },
  { id: "gridiron-ace", year: "2021", title: "2021 Gridiron Ace Auto", label: "Gridiron Ace", grader: "PSA", grade: "9", value: 400, cost: 220, loc: "fanatics", gradient: "linear-gradient(135deg,#68d391 0%,#2f855a 50%,#1a202c 100%)" },
  { id: "two-way-star", year: "2018", title: "2018 Two-Way Star Rookie", label: "Two-Way Star", grader: "SGC", grade: "9", value: 210, cost: 180, loc: "ebay_vault", gradient: "linear-gradient(130deg,#f6e05e 0%,#ed8936 40%,#2d3748 100%)" },
];

/** Slabs drawn in the hero and the OG image, in this order. */
export const HERO_SLAB_IDS = ["fire-dragon", "rookie-phenom", "two-way-star"] as const;
export const HERO_SLABS: ExampleSlab[] = HERO_SLAB_IDS.map((id) => EXAMPLE_SLABS.find((s) => s.id === id)!);

export const gradeText = (s: Pick<ExampleSlab, "grader" | "grade">) => `${s.grader} ${s.grade}`;
export const EXAMPLE_TOTAL_VALUE = EXAMPLE_SLABS.reduce((n, s) => n + s.value, 0);
export const EXAMPLE_TOTAL_COST = EXAMPLE_SLABS.reduce((n, s) => n + s.cost, 0);
export const EXAMPLE_TOTAL_GAIN = EXAMPLE_TOTAL_VALUE - EXAMPLE_TOTAL_COST;
