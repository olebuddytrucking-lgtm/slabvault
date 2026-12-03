// Pure: the ONLY place card keys are built. Shared by server, client and tests.
//
// card_key = year | set | number | variant   e.g. "2023|panini prizm|290|base"
// Grader and grade are NOT part of the key. They are separate columns, and every
// pricing query filters on card_key AND grader AND grade, so grades never mix.

/** Same regex as the CHECK constraint on price_comps.card_key / want_list.card_key (migration 010). */
export const CARD_KEY_RE = /^[0-9]{1,4}\|[a-z0-9 \-]*\|[a-z0-9\-]+\|[a-z0-9 \-]+$/;

/** NFKD, strip accents, lower-case, "&" → "and", anything not [a-z0-9-] → space, collapse, trim. */
export function normalizeKeyText(raw: string | null | undefined): string {
  return (raw ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "#004" → "4", "TG12" → "tg12", "FB05-119" → "fb05-119". Empty → "". */
export function normalizeCardNumber(raw: string | null | undefined): string {
  let n = normalizeKeyText(raw).replace(/[#\s]/g, "");
  if (/^\d+$/.test(n)) n = n.replace(/^0+(?=\d)/, "");
  return n;
}

export function normalizeVariant(raw: string | null | undefined): string {
  const v = normalizeKeyText(raw);
  return v === "" || v === "base" ? "base" : v;
}

export function normalizeYear(raw: number | string | null | undefined): string {
  const s = String(raw ?? "").trim();
  return /^\d{4}$/.test(s) && Number(s) > 0 ? s : "0";
}

export interface CardKeyInput {
  year: number | string | null | undefined;
  brandSet: string | null | undefined;
  cardNumber: string | null | undefined;
  variant: string | null | undefined;
}

/**
 * Returns null when there's no card number: without it, two different players in the
 * same year/set/variant would share a key and pool each other's sales.
 */
export function buildCardKey(input: CardKeyInput): string | null {
  const number = normalizeCardNumber(input.cardNumber);
  if (!number) return null;
  const key = [normalizeYear(input.year), normalizeKeyText(input.brandSet), number, normalizeVariant(input.variant)].join("|");
  if (key.length < 5 || key.length > 200 || !CARD_KEY_RE.test(key)) return null;
  return key;
}

/** From a card_specs row (snake_case). */
export function cardKeyFromSpec(spec: { year: number | null; brand_set: string | null; card_number: string | null; variant: string | null }): string | null {
  return buildCardKey({ year: spec.year, brandSet: spec.brand_set, cardNumber: spec.card_number, variant: spec.variant });
}

/** "PSA|10" style pool id used for grouping in memory (never sent to the DB). */
export function poolId(cardKey: string, grader: string, grade: number): string {
  return `${cardKey}#${grader.toUpperCase()}#${Number(grade).toFixed(1)}`;
}
