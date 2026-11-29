// Demo / mock catalog shared by the PSA mock, the eBay mock, and the demo seeder.
// Prices are illustrative snapshots, not live market data.
import type { CardSpecInsert, Grader, VaultCode } from "@/types/database";

export interface DemoCard {
  n: number;
  id: string;
  spec: CardSpecInsert;
  /** Median 30-day comp today. */
  comp: number;
  /** Lowest active BIN (ask) and shipping. */
  bin: number;
  binShip: number;
  courtyardBuyback: number | null;
  psaOffer: number | null;
  fanaticsComp: number | null;
  /** Owned in the demo portfolio? */
  owned: null | { cert: string; vault: VaultCode; cost: number; acquired: string };
  popCount: number | null;
  popHigher: number | null;
  /** Raw PSA "Category" string the mock returns. */
  psaCategory: string;
}

const id = (n: number) => `11111111-0000-4000-8000-${String(n).padStart(12, "0")}`;
const psa = (grade: number) => ({ grader: "PSA" as Grader, grade });

function card(
  n: number,
  s: Omit<CardSpecInsert, "grader" | "grade" | "pop_count" | "pop_higher">,
  grade: number,
  prices: Pick<DemoCard, "comp" | "bin" | "binShip" | "courtyardBuyback" | "psaOffer" | "fanaticsComp">,
  owned: DemoCard["owned"],
  pop: [number | null, number | null],
  psaCategory: string,
): DemoCard {
  return {
    n,
    id: id(n),
    spec: { ...s, ...psa(grade), pop_count: pop[0], pop_higher: pop[1] },
    ...prices,
    owned,
    popCount: pop[0],
    popHigher: pop[1],
    psaCategory,
  };
}

export const DEMO_CATALOG: DemoCard[] = [
  card(1, { category: "sports", sport_or_game: "Basketball", year: 2023, brand_set: "Panini Prizm", card_number: "136", subject_name: "Victor Wembanyama", variant: "Silver Prizm" }, 10,
    { comp: 1450, bin: 1595, binShip: 0, courtyardBuyback: null, psaOffer: 1310, fanaticsComp: 1420 },
    { cert: "91827301", vault: "psa_vault", cost: 1180, acquired: "2024-03-14" }, [3102, 0], "BASKETBALL CARDS"),
  card(2, { category: "sports", sport_or_game: "Football", year: 2017, brand_set: "Panini Prizm", card_number: "269", subject_name: "Patrick Mahomes II", variant: "Base" }, 10,
    { comp: 1180, bin: 1299, binShip: 0, courtyardBuyback: null, psaOffer: null, fanaticsComp: 1150 },
    { cert: "91827302", vault: "fanatics", cost: 1420, acquired: "2023-02-10" }, [4890, 0], "FOOTBALL CARDS"),
  card(3, { category: "sports", sport_or_game: "Baseball", year: 2018, brand_set: "Topps Update", card_number: "US1", subject_name: "Shohei Ohtani", variant: "Base" }, 10,
    { comp: 420, bin: 459, binShip: 4.99, courtyardBuyback: null, psaOffer: null, fanaticsComp: null },
    { cert: "91827303", vault: "physical", cost: 310, acquired: "2022-08-01" }, [12450, 0], "BASEBALL CARDS"),
  card(4, { category: "tcg", sport_or_game: "Pokemon", year: 2023, brand_set: "Pokemon SV 151", card_number: "199", subject_name: "Charizard ex", variant: "Special Illustration Rare" }, 10,
    { comp: 365, bin: 255, binShip: 5, courtyardBuyback: 330, psaOffer: null, fanaticsComp: null },
    { cert: "91827304", vault: "courtyard", cost: 240, acquired: "2024-01-22" }, [21877, 0], "TCG CARDS"),
  card(5, { category: "tcg", sport_or_game: "Pokemon", year: 2021, brand_set: "Pokemon Evolving Skies", card_number: "215", subject_name: "Umbreon VMAX", variant: "Alternate Art" }, 10,
    { comp: 2050, bin: 1690, binShip: 0, courtyardBuyback: 1820, psaOffer: null, fanaticsComp: null },
    { cert: "91827305", vault: "psa_vault", cost: 1650, acquired: "2023-11-05" }, [5320, 0], "TCG CARDS"),
  card(6, { category: "sports", sport_or_game: "Basketball", year: 2018, brand_set: "Panini Prizm", card_number: "280", subject_name: "Luka Doncic", variant: "Base" }, 10,
    { comp: 540, bin: 589, binShip: 0, courtyardBuyback: null, psaOffer: null, fanaticsComp: 525 },
    { cert: "91827306", vault: "ebay_vault", cost: 720, acquired: "2021-06-18" }, [9210, 0], "BASKETBALL CARDS"),
  card(7, { category: "sports", sport_or_game: "Baseball", year: 2011, brand_set: "Topps Update", card_number: "US175", subject_name: "Mike Trout", variant: "Base" }, 10,
    { comp: 950, bin: 1025, binShip: 0, courtyardBuyback: null, psaOffer: 880, fanaticsComp: null },
    { cert: "91827307", vault: "physical", cost: 610, acquired: "2019-04-30" }, [11340, 0], "BASEBALL CARDS"),
  card(8, { category: "tcg", sport_or_game: "Pokemon", year: 2024, brand_set: "Pokemon Surging Sparks", card_number: "238", subject_name: "Pikachu ex", variant: "Special Illustration Rare" }, 10,
    { comp: 520, bin: 380, binShip: 0, courtyardBuyback: null, psaOffer: 440, fanaticsComp: null },
    { cert: "91827308", vault: "ebay_vault", cost: 410, acquired: "2025-02-12" }, [8650, 0], "TCG CARDS"),
  card(9, { category: "tcg", sport_or_game: "Pokemon", year: 2025, brand_set: "Pokemon Prismatic Evolutions", card_number: "161", subject_name: "Umbreon ex", variant: "Special Illustration Rare" }, 10,
    { comp: 1300, bin: 1389, binShip: 0, courtyardBuyback: 1180, psaOffer: null, fanaticsComp: null },
    { cert: "91827309", vault: "courtyard", cost: 980, acquired: "2025-04-02" }, [6120, 0], "TCG CARDS"),
  card(10, { category: "tcg", sport_or_game: "One Piece", year: 2022, brand_set: "One Piece Romance Dawn", card_number: "OP01-120", subject_name: "Shanks", variant: "Alternate Art" }, 10,
    { comp: 350, bin: 262, binShip: 4, courtyardBuyback: 315, psaOffer: null, fanaticsComp: null },
    { cert: "91827310", vault: "physical", cost: 295, acquired: "2024-07-19" }, [2780, 0], "TCG CARDS"),
  card(11, { category: "sports", sport_or_game: "Football", year: 2020, brand_set: "Panini Prizm", card_number: "325", subject_name: "Justin Herbert", variant: "Base" }, 10,
    { comp: 190, bin: 209, binShip: 4.5, courtyardBuyback: null, psaOffer: null, fanaticsComp: 185 },
    { cert: "91827311", vault: "psa_vault", cost: 340, acquired: "2021-09-09" }, [7720, 0], "FOOTBALL CARDS"),
  card(12, { category: "tcg", sport_or_game: "Pokemon", year: 2023, brand_set: "Pokemon Crown Zenith", card_number: "GG69", subject_name: "Giratina VSTAR", variant: "Galarian Gallery" }, 10,
    { comp: 240, bin: 262, binShip: 0, courtyardBuyback: 205, psaOffer: null, fanaticsComp: null },
    { cert: "91827312", vault: "courtyard", cost: 175, acquired: "2023-12-01" }, [9876, 0], "TCG CARDS"),
  // Watch-only (not owned) — power the Watchlist and Arbitrage Feed
  card(13, { category: "sports", sport_or_game: "Basketball", year: 2003, brand_set: "Topps Chrome", card_number: "111", subject_name: "LeBron James", variant: "Base" }, 9,
    { comp: 2400, bin: 1850, binShip: 15, courtyardBuyback: null, psaOffer: null, fanaticsComp: 2350 },
    null, [3611, 418], "BASKETBALL CARDS"),
  card(14, { category: "tcg", sport_or_game: "Pokemon", year: 1999, brand_set: "Pokemon Base Set", card_number: "4", subject_name: "Charizard", variant: "Holo Unlimited" }, 9,
    { comp: 1250, bin: 1349, binShip: 0, courtyardBuyback: null, psaOffer: null, fanaticsComp: null },
    null, [9012, 1822], "TCG CARDS"),
];

/** Same curve as the SQL seed: ends exactly at `comp` today (daysAgo = 0). */
export function demoCompOnDay(card: DemoCard, daysAgo: number) {
  const v = card.comp * (1 + 0.05 * Math.sin(daysAgo * 0.45 + card.n) - 0.05 * Math.sin(card.n) + 0.0015 * daysAgo);
  return Math.round(v * 100) / 100;
}

/** Placeholder slab art (SVG data URI) for demo/mock certs with no real images. */
export function placeholderSlabImage(title: string, grade: string, side: "front" | "back", hue: number) {
  const safe = title.replace(/[<>&"']/g, "").slice(0, 60);
  const words = safe.split(" ");
  const line1 = words.slice(0, 3).join(" ").slice(0, 26);
  const line2 = words.slice(3, 7).join(" ").slice(0, 30);
  const svg =
    side === "front"
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="500" viewBox="0 0 300 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,22%)"/></linearGradient></defs><rect width="300" height="500" rx="18" fill="#e2e8f0"/><rect x="14" y="14" width="272" height="78" rx="6" fill="#fff" stroke="#dc2626" stroke-width="3"/><text x="26" y="44" font-family="Arial" font-size="12" font-weight="700" fill="#111">${line1}</text><text x="26" y="62" font-family="Arial" font-size="11" fill="#333">${line2}</text><text x="274" y="84" text-anchor="end" font-family="Arial" font-size="18" font-weight="800" fill="#dc2626">${grade}</text><rect x="30" y="110" width="240" height="370" rx="10" fill="url(#g)"/><circle cx="150" cy="260" r="70" fill="rgba(255,255,255,.18)"/><text x="150" y="440" text-anchor="middle" font-family="Arial" font-size="14" fill="rgba(255,255,255,.85)">DEMO SLAB</text></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="500" viewBox="0 0 300 500"><rect width="300" height="500" rx="18" fill="#e2e8f0"/><rect x="14" y="14" width="272" height="78" rx="6" fill="#fff" stroke="#dc2626" stroke-width="3"/><g fill="#000">${Array.from({ length: 40 }, (_, i) => `<rect x="${40 + i * 5.5}" y="36" width="${i % 3 === 0 ? 3 : 1.5}" height="34"/>`).join("")}</g><rect x="30" y="110" width="240" height="370" rx="10" fill="hsl(${hue},25%,30%)"/><text x="150" y="300" text-anchor="middle" font-family="Arial" font-size="16" fill="rgba(255,255,255,.6)">BACK</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const keyOf = (s: Pick<CardSpecInsert, "category" | "year" | "brand_set" | "card_number" | "subject_name" | "grader" | "grade">) =>
  [s.category, s.year, s.brand_set, s.card_number, s.subject_name, s.grader, Number(s.grade)].join("|").toLowerCase();

/** Match by canonical fields (IDs can differ if the SQL seed wasn't run). */
export function findDemoCard(spec: Pick<CardSpecInsert, "category" | "year" | "brand_set" | "card_number" | "subject_name" | "grader" | "grade"> & { id?: string }) {
  return DEMO_CATALOG.find((c) => c.id === spec.id) ?? DEMO_CATALOG.find((c) => keyOf(c.spec) === keyOf(spec));
}
