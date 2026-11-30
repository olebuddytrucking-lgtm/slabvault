import type { GradeCheck } from "@/types/database";

/** Simple card-shaped SVG thumbnail so demo screens never show broken images. */
export function demoCardSvg(title: string, hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="350" viewBox="0 0 250 350"><rect width="250" height="350" rx="12" fill="#1c2330"/><rect x="16" y="16" width="218" height="318" rx="6" fill="hsl(${hue} 55% 38%)"/><rect x="30" y="30" width="190" height="210" rx="4" fill="hsl(${hue} 60% 22%)"/><circle cx="125" cy="135" r="56" fill="hsl(${hue} 70% 62%)" opacity="0.85"/><rect x="30" y="256" width="190" height="62" rx="4" fill="#0d1117" opacity="0.6"/><text x="125" y="292" font-family="Arial" font-size="15" fill="#e6edf3" text-anchor="middle">${title.replace(/[<>&"]/g, "")}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export const DEMO_IMAGE_PREFIX = "demo/";

const DEMO_ROWS: { name: string; year: number; set: string; num: string; hue: number; partial: Partial<GradeCheck> }[] = [
  {
    name: "Charizard Holo",
    year: 1999,
    set: "Pokémon Base Set",
    num: "4/102",
    hue: 18,
    partial: {
      centering_front: { lr: [54, 46], tb: [57, 43], lrLabel: "54/46", tbLabel: "57/43", worstPct: 57, maxGrade: 9 },
      centering_back: { lr: [62, 38], tb: [60, 40], lrLabel: "62/38", tbLabel: "60/40", worstPct: 62, maxGrade: 10 },
      corners: { score: 8.5, notes: "Light whitening on the back top-left corner." },
      edges: { score: 9, notes: "Clean edges, no chipping seen." },
      surface: { score: 8.5, notes: "One faint print line across the holo." },
      grade_distribution: [
        { grade: 9, pct: 35 },
        { grade: 8, pct: 55 },
        { grade: 7, pct: 10 },
      ],
      confidence: "medium",
      raw_value: 320,
      graded_values: { "10": 4200, "9": 1250, "8": 640, "7": 420 },
      fee: 75,
      shipping: 20,
      expected_value: 831.5,
      gain: 416.5,
      verdict: "grade_it",
    },
  },
  {
    name: "Shohei Ohtani Rookie",
    year: 2018,
    set: "Topps Update",
    num: "US1",
    hue: 210,
    partial: {
      centering_front: { lr: [66, 34], tb: [55, 45], lrLabel: "66/34", tbLabel: "55/45", worstPct: 66, maxGrade: 7 },
      centering_back: null,
      corners: { score: 9, notes: "Sharp corners." },
      edges: { score: 8.5, notes: "Minor roughness on the right edge." },
      surface: { score: 9, notes: "No scratches seen." },
      grade_distribution: [
        { grade: 7, pct: 60 },
        { grade: 6, pct: 30 },
        { grade: 5, pct: 10 },
      ],
      confidence: "medium",
      raw_value: 45,
      graded_values: { "10": 400, "9": 140, "8": 80, "7": 55, "6": 45, "5": 38 },
      fee: 25,
      shipping: 15,
      expected_value: 50.3,
      gain: -34.7,
      verdict: "sell_raw",
    },
  },
  {
    name: "Pikachu Illustrator Promo",
    year: 2023,
    set: "Scarlet & Violet Promo",
    num: "SVP 027",
    hue: 52,
    partial: {
      centering_front: { lr: [52, 48], tb: [53, 47], lrLabel: "52/48", tbLabel: "53/47", worstPct: 53, maxGrade: 10 },
      centering_back: { lr: [58, 42], tb: [55, 45], lrLabel: "58/42", tbLabel: "55/45", worstPct: 58, maxGrade: 10 },
      corners: { score: 9.5, notes: "Corners look factory sharp." },
      edges: { score: 9.5, notes: "Clean edges." },
      surface: { score: 9, notes: "Tiny dimple near the bottom border; check in hand." },
      grade_distribution: [
        { grade: 10, pct: 30 },
        { grade: 9, pct: 55 },
        { grade: 8, pct: 15 },
      ],
      confidence: "high",
      raw_value: 18,
      graded_values: { "10": 85, "9": 38, "8": 24 },
      fee: 25,
      shipping: 15,
      expected_value: 50.0,
      gain: -8,
      verdict: "sell_raw",
    },
  },
];

/** The 3 demo checks that make the screens look alive (demo account / screenshots). */
export function demoGradeChecks(userId: string, now = new Date()): GradeCheck[] {
  return DEMO_ROWS.map((r, i) => ({
    id: `00000000-0000-4000-9000-00000000000${i + 1}`,
    user_id: userId,
    card_name: r.name,
    year: r.year,
    set_name: r.set,
    card_number: r.num,
    front_image_path: `${DEMO_IMAGE_PREFIX}${i}`,
    back_image_path: null,
    centering_front: null,
    centering_back: null,
    corners: null,
    edges: null,
    surface: null,
    grade_distribution: [],
    confidence: null,
    raw_value: 0,
    graded_values: {},
    fee: 0,
    shipping: 0,
    expected_value: 0,
    gain: 0,
    verdict: null,
    status: i === 0 ? "to_grade" : "checked",
    is_public: i === 0,
    created_at: new Date(now.getTime() - (i + 1) * 36 * 3_600_000).toISOString(),
    ...r.partial,
  }));
}

export function demoImageUrl(path: string): string | null {
  if (!path.startsWith(DEMO_IMAGE_PREFIX)) return null;
  const i = Number(path.slice(DEMO_IMAGE_PREFIX.length));
  const row = DEMO_ROWS[i];
  return row ? demoCardSvg(row.name, row.hue) : null;
}
