/**
 * Spreadsheet (CSV) import: parsing, header mapping and row validation.
 * Pure and dependency-free so the browser preview and the server action run the same checks.
 */
import { GRADERS, VAULT_CODES, type Grader, type VaultCode } from "@/types/database";
import { buybackVaultsEnabled } from "@/lib/feature-flags";
import { CUSTODY_PLATFORM_CODES, fallbackVaultLocation, isCustodyPlatform, validateCustodyInput, type CustodyInput } from "@/lib/custody";


export const CSV_MAX_ROWS = 500;
export const CSV_MAX_BYTES = 1_000_000;

export const CSV_TEMPLATE_HEADERS = [
  "grader",
  "grade",
  "cert_number",
  "year",
  "set",
  "card_name",
  "card_number",
  "variety",
  "cost",
  "purchase_date",
  "notes",
  "my_value",
  "sport_or_game",
  "vault",
] as const;

export const CSV_TEMPLATE =
  CSV_TEMPLATE_HEADERS.join(",") +
  "\n" +
  [
    "PSA,10,12345678,2023,Panini Prizm,Victor Wembanyama,136,Silver,950.00,2024-01-15,Pulled from hobby box,1450.00,Basketball,psa_vault",
    "BGS,9.5,,1999,Pokemon Base Set,Charizard,4,Holo,2400,2023-06-02,,3100,Pokemon,physical",
    "SGC,9,,2018,Topps Update,Shohei Ohtani,US1,Base,180,,,,Baseball,",
  ].join("\n") +
  "\n";

/** Header aliases (lower-cased, spaces/punctuation stripped) → canonical field. */
const ALIASES: Record<string, keyof CsvRowInput> = {
  grader: "grader", company: "grader", gradingcompany: "grader",
  grade: "grade",
  cert: "certNumber", certnumber: "certNumber", certno: "certNumber", serial: "certNumber",
  year: "year",
  set: "brandSet", brand: "brandSet", setname: "brandSet", brandset: "brandSet",
  cardname: "subjectName", name: "subjectName", player: "subjectName", character: "subjectName", subject: "subjectName",
  number: "cardNumber", cardnumber: "cardNumber", cardno: "cardNumber",
  variety: "variant", variant: "variant", parallel: "variant",
  cost: "cost", costbasis: "cost", price: "cost", purchaseprice: "cost", paid: "cost",
  purchasedate: "purchaseDate", acquired: "purchaseDate", acquireddate: "purchaseDate", date: "purchaseDate", datepurchased: "purchaseDate",
  notes: "notes", note: "notes",
  myvalue: "myValue", currentvalue: "myValue", value: "myValue", estimatedvalue: "myValue", marketvalue: "myValue",
  sportorgame: "sportOrGame", sport: "sportOrGame", game: "sportOrGame", category: "sportOrGame",
  vault: "vault", location: "vault", vaultlocation: "vault",
  customname: "customName", vaultname: "customName", locationname: "customName",
  underlyingvault: "underlyingVault", heldat: "underlyingVault",
};

export interface CsvRowInput {
  grader: string;
  grade: string;
  certNumber: string;
  year: string;
  brandSet: string;
  subjectName: string;
  cardNumber: string;
  variant: string;
  cost: string;
  purchaseDate: string;
  notes: string;
  myValue: string;
  sportOrGame: string;
  vault: string;
  customName: string;
  underlyingVault: string;
}

export interface CsvSlab {
  line: number;
  grader: Grader;
  grade: number;
  certNumber: string;
  year: number;
  brandSet: string;
  subjectName: string;
  cardNumber: string;
  variant: string;
  cost: number;
  purchaseDate: string | null;
  notes: string | null;
  myValue: number | null;
  sportOrGame: string;
  vault: VaultCode | null;
  custody: CustodyInput | null;
}

export type CsvRowResult = { line: number; ok: true; slab: CsvSlab } | { line: number; ok: false; errors: string[]; raw: Partial<CsvRowInput> };

/** RFC-4180-ish parser: quoted fields, escaped quotes, CRLF/LF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

const norm = (h: string) => h.toLowerCase().replace(/[#]/g, "number").replace(/[^a-z0-9]/g, "");

export function mapHeaders(header: string[]): { map: (keyof CsvRowInput | null)[]; missing: string[] } {
  const map = header.map((h) => ALIASES[norm(h)] ?? null);
  const missing: string[] = [];
  if (!map.includes("subjectName")) missing.push("card_name");
  if (!map.includes("grader")) missing.push("grader");
  if (!map.includes("grade")) missing.push("grade");
  return { map, missing };
}

const money = (raw: string): number | null | "bad" => {
  const t = raw.replace(/[$,\s]/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : "bad";
};

function normalizeDate(raw: string): string | null | "bad" {
  const t = raw.trim();
  if (!t) return null;
  let y: number, m: number, d: number;
  let mt = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (mt) [y, m, d] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else if ((mt = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
    [m, d, y] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
    if (y < 100) y += 2000;
  } else return "bad";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "bad";
  if (dt.getTime() > Date.now() + 86_400_000) return "bad";
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const VAULT_ALIASES: Record<string, VaultCode> = {
  psavault: "psa_vault", psa: "psa_vault", courtyard: "courtyard", ebayvault: "ebay_vault", ebay: "ebay_vault",
  fanatics: "fanatics", fanaticscollect: "fanatics", physical: "physical", safe: "physical", home: "physical", mysafe: "physical",
};

export function validateRow(r: Partial<CsvRowInput>, line: number): CsvRowResult {
  const errors: string[] = [];
  const get = (k: keyof CsvRowInput) => (r[k] ?? "").trim();

  const graderRaw = get("grader").toUpperCase();
  const grader = (GRADERS as readonly string[]).includes(graderRaw) ? (graderRaw as Grader) : null;
  if (!grader) errors.push(`Grader must be one of ${GRADERS.join(", ")}`);

  const gradeText = get("grade");
  const gradeNum = gradeText.match(/(\d+(?:\.\d)?)\s*$/)?.[1];
  const grade = /auth/i.test(gradeText) ? 0 : gradeNum ? Number(gradeNum) : Number.NaN;
  if (!Number.isFinite(grade) || grade < 0 || grade > 10 || Math.round(grade * 2) !== grade * 2) errors.push("Grade must be 1–10 in half steps (or Authentic)");

  const subjectName = get("subjectName").slice(0, 80);
  if (!subjectName) errors.push("Card name is required");

  const certNumber = get("certNumber").replace(/[^0-9A-Za-z-]/g, "").toUpperCase();
  if (certNumber.length > 20) errors.push("Cert # is too long");

  const yearRaw = get("year");
  const year = yearRaw === "" ? 0 : Number.parseInt(yearRaw, 10);
  if (yearRaw !== "" && (!Number.isFinite(year) || year < 1850 || year > new Date().getFullYear() + 1)) errors.push("Year looks wrong");

  const cost = money(get("cost"));
  if (cost === "bad") errors.push("Cost must be a number");
  const myValue = money(get("myValue"));
  if (myValue === "bad") errors.push("My value must be a number");
  const purchaseDate = normalizeDate(get("purchaseDate"));
  if (purchaseDate === "bad") errors.push("Purchase date must be YYYY-MM-DD or MM/DD/YYYY");

  const vaultRaw = get("vault");
  let vault: VaultCode | null = null;
  let custody: CustodyInput | null = null;
  if (vaultRaw) {
    const v = vaultRaw.toLowerCase().replace(/[^a-z]/g, "");
    const raw = vaultRaw.toLowerCase();
    const CUSTODY_ALIASES: Record<string, CustodyInput["platform"]> = {
      ...VAULT_ALIASES,
      powerpacks: "power_packs",
      powerpack: "power_packs",
      gamestop: "power_packs",
      trove: "trove",
      stadiumvault: "stadium_vault",
      stadium: "stadium_vault",
      thecollectibles: "the_collectibles",
      collectibles: "the_collectibles",
      other: "other",
    };
    const found = (isCustodyPlatform(raw) ? raw : CUSTODY_ALIASES[v] ?? ((VAULT_CODES as readonly string[]).includes(raw) ? raw : null)) as CustodyInput["platform"] | null;
    // Flag off: only the original five vault locations are recognised, exactly as before.
    const platform = found && isCustodyPlatform(found) ? found : null;
    if (!platform) {
      errors.push(buybackVaultsEnabled()
        ? `Location must be one of ${[...VAULT_CODES, "power_packs", "trove", "stadium_vault", "the_collectibles", "other"].join(", ")}`
        : `Vault must be one of ${VAULT_CODES.join(", ")}`);
    } else {
      const underlyingRaw = get("underlyingVault").toLowerCase().replace(/[^a-z]/g, "");
      const underlying = !buybackVaultsEnabled() ? null : underlyingRaw === "psavault" || underlyingRaw === "psa" ? "psa_vault"
        : underlyingRaw === "fanatics" || underlyingRaw === "fanaticsvault" ? "fanatics"
        : null;
      try {
        custody = validateCustodyInput({
          platform,
          customName: get("customName") || undefined,
          underlyingVaultCode: underlying,
        });
        vault = fallbackVaultLocation(custody);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "Invalid location");
      }
    }
  }

  if (errors.length || !grader || cost === "bad" || myValue === "bad" || purchaseDate === "bad") return { line, ok: false, errors, raw: r };
  return {
    line,
    ok: true,
    slab: {
      line,
      grader,
      grade,
      certNumber,
      year,
      brandSet: get("brandSet").slice(0, 80),
      subjectName,
      cardNumber: get("cardNumber").replace(/^#/, "").slice(0, 20),
      variant: get("variant").slice(0, 60) || "Base",
      cost: cost ?? 0,
      purchaseDate,
      notes: get("notes").slice(0, 500) || null,
      myValue,
      sportOrGame: get("sportOrGame").slice(0, 40),
      vault,
      custody,
    },
  };
}

/** Parse + validate a whole file. Also flags duplicate grader+cert pairs inside the file. */
export function analyzeCsv(text: string): { headerMissing: string[]; rows: CsvRowResult[]; tooMany: boolean } {
  const table = parseCsv(text);
  if (table.length === 0) return { headerMissing: ["card_name", "grader", "grade"], rows: [], tooMany: false };
  const { map, missing } = mapHeaders(table[0]!);
  if (missing.length) return { headerMissing: missing, rows: [], tooMany: false };
  const body = table.slice(1);
  const tooMany = body.length > CSV_MAX_ROWS;
  const seen = new Set<string>();
  const rows = body.slice(0, CSV_MAX_ROWS).map((cells, i) => {
    const raw: Partial<CsvRowInput> = {};
    map.forEach((k, idx) => {
      if (k && cells[idx] != null && raw[k] == null) raw[k] = cells[idx];
    });
    const res = validateRow(raw, i + 2);
    if (res.ok && res.slab.certNumber) {
      const key = `${res.slab.grader}:${res.slab.certNumber}`;
      if (seen.has(key)) return { line: i + 2, ok: false as const, errors: ["Duplicate cert # earlier in this file"], raw };
      seen.add(key);
    }
    return res;
  });
  return { headerMissing: [], rows, tooMany };
}
