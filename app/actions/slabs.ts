"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BULK_IMPORT_MAX, MANUAL_REFRESH_COOLDOWN_MIN, VAULT_LABELS } from "@/lib/constants";
import { custodyInputForSlab, isCustodyPlatform, displayLocationLabel, fallbackVaultLocation, locationKey, validateCustodyInput, type CustodyInput, type CustodyPlatformCode } from "@/lib/custody";
import { buybackVaultsEnabled } from "@/lib/feature-flags";
import { isSupabaseConfigured } from "@/lib/env";
import { requireSession } from "@/lib/data";
import { seedDemoPortfolio, type DemoSeedResult } from "@/lib/data/demo-seed";
import { isValidPsaCert, normalizeCert, psaCallsPerLookup, psaCallsRemaining } from "@/lib/services/psa-api";
import { certCache, persistSlabCustody, resolveCert, saveSlabs } from "@/lib/services/slab-import";
import { buildDashboardData } from "@/lib/services/portfolio";
import { evaluateWatchAlerts, syncSpecQuotes } from "@/lib/services/quote-sync";
import { notifyTriggeredAlerts } from "@/lib/services/email-alerts";
import { assertCanAddSlabs, assertCanUseLocation, assertFeature, limitsFor, moveVaultCapMessage, type LimitAudience } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import { errorMessage, formatGrade } from "@/lib/utils";
import { GRADERS, VAULT_CODES, type ActionResult, type CertLookupResult } from "@/types/database";
import { buildManualLookup } from "@/lib/services/manual-slab";
import { analyzeCsv, CSV_MAX_BYTES, CSV_MAX_ROWS } from "@/lib/csv-import";
import { classifyCategory } from "@/lib/services/psa-api";
import { clearUserSlabNote } from "@/lib/services/slab-notes";

// ─── Schemas ─────────────────────────────────────────────────────────────────
const VaultSchema = z.enum(VAULT_CODES);
const PlatformSchema = z.string().refine((c): c is CustodyPlatformCode => isCustodyPlatform(c), "Pick a location.") as unknown as z.ZodType<CustodyPlatformCode>;
const MoneySchema = z.coerce.number().min(0).max(10_000_000).multipleOf(0.01).optional();
const CustodyFields = {
  platform: PlatformSchema.optional(),
  customName: z.string().max(80).optional(),
  underlyingVaultCode: VaultSchema.nullable().optional(),
};

function custodyFrom(data: { platform?: CustodyInput["platform"]; customName?: string; underlyingVaultCode?: (typeof VAULT_CODES)[number] | null; vaultLocation?: (typeof VAULT_CODES)[number] }): CustodyInput {
  const platform = data.platform ?? data.vaultLocation;
  if (!platform) throw new Error("Pick a location.");
  return validateCustodyInput({
    platform,
    customName: data.customName,
    underlyingVaultCode: data.underlyingVaultCode,
  });
}

async function existingCustodyKeys(store: Awaited<ReturnType<typeof requireSession>>["store"], userId: string, slabs: { id: string; vault_location: (typeof VAULT_CODES)[number] }[]) {
  const { rows } = await store.listSlabCustody(userId);
  const by = new Map(rows.map((r) => [r.user_slab_id, r]));
  return slabs.map((s) => custodyInputForSlab(s, by.get(s.id) ?? null));
}
const DateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

const AddSingleSchema = z.object({
  certNumber: z.string().min(1).max(20),
  vaultLocation: VaultSchema.optional(),
  costBasis: MoneySchema,
  acquiredDate: DateSchema,
  notes: z.string().max(500).optional(),
  ...CustodyFields,
});

const ManualSchema = z.object({
  certNumber: z
    .string()
    .max(20)
    .optional()
    .transform((v) => (v ?? "").replace(/[^0-9A-Za-z-]/g, "").toUpperCase()),
  grader: z.enum(GRADERS),
  category: z.enum(["sports", "tcg"]),
  sportOrGame: z.string().trim().min(1).max(40),
  subjectName: z.string().trim().min(1).max(80),
  year: z.coerce.number().int().min(0).max(2100).optional(),
  brandSet: z.string().trim().max(80).optional(),
  cardNumber: z.string().trim().max(20).optional(),
  variant: z.string().trim().max(60).optional(),
  grade: z.coerce.number().min(0).max(10).multipleOf(0.5),
  vaultLocation: VaultSchema.optional(),
  costBasis: MoneySchema,
  myValue: MoneySchema,
  acquiredDate: DateSchema,
  notes: z.string().max(500).optional(),
  ...CustodyFields,
});

const BulkSchema = z.object({
  rawCerts: z.string().min(1).max(20_000),
  vaultLocation: VaultSchema.optional(),
  defaultCostBasis: MoneySchema,
  ...CustodyFields,
});

const LookupSchema = z.object({ certNumbers: z.array(z.string().max(20)).min(1).max(BULK_IMPORT_MAX) });
const IdSchema = z.string().uuid();
const UpdateSchema = z.object({
  slabId: z.string().uuid(),
  vaultLocation: VaultSchema.optional(),
  costBasis: MoneySchema,
  myValue: z.coerce.number().min(0).max(10_000_000).multipleOf(0.01).nullable().optional(),
  notes: z.string().max(500).optional(),
  ...CustodyFields,
  feeOverride: z.object({
    sellerFeePct: z.coerce.number().min(0).max(1).nullable().optional(),
    flatFee: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
    shippingDeduction: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
    withdrawalFee: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  }).optional(),
});

const fail = (err: unknown): { ok: false; error: string } => ({ ok: false, error: errorMessage(err) });
const firstIssue = (e: z.ZodError) => e.issues[0] ? `${e.issues[0].path.join(".") || "input"}: ${e.issues[0].message}` : "Invalid input";

// ─── Actions ─────────────────────────────────────────────────────────────────

/** Instant preview before saving (no DB writes). */
export async function lookupCerts(input: z.input<typeof LookupSchema>): Promise<ActionResult<{ results: CertLookupResult[]; errors: { cert: string; error: string }[]; psaCallsRemaining: number | null }>> {
  const parsed = LookupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const { store } = await requireSession();
    const results: CertLookupResult[] = [];
    const errors: { cert: string; error: string }[] = [];
    for (const raw of [...new Set(parsed.data.certNumbers.map(normalizeCert))]) {
      try {
        results.push(await resolveCert(store, raw));
      } catch (err) {
        errors.push({ cert: raw, error: errorMessage(err) });
        if (errorMessage(err).includes("daily API budget")) break;
      }
    }
    const remaining = psaCallsRemaining();
    return { ok: true, data: { results, errors, psaCallsRemaining: Number.isFinite(remaining) ? remaining : null } };
  } catch (err) {
    return fail(err);
  }
}

export async function addSingleSlab(input: z.input<typeof AddSingleSchema>): Promise<ActionResult<{ slabId: string; title: string }>> {
  const parsed = AddSingleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const profile = await store.getProfile(userId, email);
    const existing = await store.listUserSlabs(userId);
    const custody = custodyFrom(parsed.data);
    assertCanAddSlabs(profile.tier, await existingCustodyKeys(store, userId, existing), [custody], audience);

    const lookup = await resolveCert(store, parsed.data.certNumber);
    const { inserted } = await saveSlabs(store, userId, [
      { lookup, vault: fallbackVaultLocation(custody), custody, cost: parsed.data.costBasis ?? 0, acquired: parsed.data.acquiredDate, notes: parsed.data.notes },
    ]);
    revalidatePath("/");
    return { ok: true, data: { slabId: inserted[0]!.id, title: lookup.title } };
  } catch (err) {
    return fail(err);
  }
}

/** Manual entry: works without PSA / eBay API access (any grader, cert optional). */
export async function addManualSlab(input: z.input<typeof ManualSchema>): Promise<ActionResult<{ slabId: string; title: string }>> {
  const parsed = ManualSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const d = parsed.data;
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const profile = await store.getProfile(userId, email);
    const existing = await store.listUserSlabs(userId);
    const custody = custodyFrom(d);
    assertCanAddSlabs(profile.tier, await existingCustodyKeys(store, userId, existing), [custody], audience);

    const certNumber = d.certNumber || `MANUAL-${Date.now().toString(36).toUpperCase()}`;
    if (existing.some((s) => s.grader === d.grader && s.cert_number === certNumber)) {
      return { ok: false, error: `${d.grader} cert ${certNumber} is already in your portfolio.` };
    }
    const lookup = buildManualLookup({
      certNumber,
      grader: d.grader,
      category: d.category,
      sportOrGame: d.sportOrGame,
      year: d.year ?? 0,
      brandSet: d.brandSet ?? "",
      cardNumber: d.cardNumber ?? "",
      subjectName: d.subjectName,
      variant: d.variant || "Base",
      grade: d.grade,
    });
    const title = lookup.title;
    const { inserted } = await saveSlabs(store, userId, [
      { lookup, vault: fallbackVaultLocation(custody), custody, cost: d.costBasis ?? 0, acquired: d.acquiredDate, notes: d.notes, myValue: d.myValue },
    ]);
    revalidatePath("/");
    return { ok: true, data: { slabId: inserted[0]!.id, title } };
  } catch (err) {
    return fail(err);
  }
}

/** Spreadsheet import (all plans). Re-validates every row server-side, skips duplicates, respects plan caps. */
export async function importCsvSlabs(input: {
  csv: string;
  defaultVault: string;
}): Promise<ActionResult<{ imported: number; skipped: { line: number; reason: string }[] }>> {
  let defaultCustody: CustodyInput | null = null;
  try {
    defaultCustody = custodyFrom({ platform: input.defaultVault as CustodyInput["platform"] });
  } catch {
    const vaultParsed = VaultSchema.safeParse(input.defaultVault);
    if (!vaultParsed.success) return { ok: false, error: "Pick a location." };
    defaultCustody = custodyFrom({ vaultLocation: vaultParsed.data });
  }
  if (typeof input.csv !== "string" || input.csv.length === 0) return { ok: false, error: "The file is empty." };
  if (input.csv.length > CSV_MAX_BYTES) return { ok: false, error: "That file is over 1 MB. Split it into smaller files." };
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const analysis = analyzeCsv(input.csv);
    if (analysis.headerMissing.length) return { ok: false, error: `Missing column(s): ${analysis.headerMissing.join(", ")}. Download the template to see the format.` };

    const skipped: { line: number; reason: string }[] = [];
    const existing = await store.listUserSlabs(userId);
    const owned = new Set(existing.map((s) => `${s.grader}:${s.cert_number}`));
    const stamp = Date.now().toString(36).toUpperCase();
    const items: Parameters<typeof saveSlabs>[2] = [];
    for (const r of analysis.rows) {
      if (!r.ok) {
        skipped.push({ line: r.line, reason: r.errors.join("; ") });
        continue;
      }
      const s = r.slab;
      if (s.certNumber && owned.has(`${s.grader}:${s.certNumber}`)) {
        skipped.push({ line: r.line, reason: `${s.grader} ${s.certNumber} is already in your portfolio` });
        continue;
      }
      const cls = classifyCategory({ Category: s.sportOrGame || null, Subject: s.subjectName, Brand: s.brandSet });
      const lookup = buildManualLookup({
        certNumber: s.certNumber || `MANUAL-${stamp}-${r.line}`,
        grader: s.grader,
        category: cls.category,
        sportOrGame: s.sportOrGame || cls.sport_or_game,
        year: s.year,
        brandSet: s.brandSet,
        cardNumber: s.cardNumber,
        subjectName: s.subjectName,
        variant: s.variant,
        grade: s.grade,
      });
      items.push({
        lookup,
        vault: s.vault ?? fallbackVaultLocation(defaultCustody),
        custody: s.custody ?? defaultCustody,
        cost: s.cost,
        acquired: s.purchaseDate ?? undefined,
        notes: s.notes ?? undefined,
        myValue: s.myValue ?? undefined,
      });
    }
    if (analysis.tooMany) skipped.push({ line: 0, reason: `Only the first ${CSV_MAX_ROWS} rows were read. Import the rest in another file.` });
    if (items.length === 0) return { ok: true, data: { imported: 0, skipped } };

    const profile = await store.getProfile(userId, email);
    assertCanAddSlabs(profile.tier, await existingCustodyKeys(store, userId, existing), items.map((i) => i.custody ?? i.vault!), audience);
    const { inserted } = await saveSlabs(store, userId, items);
    revalidatePath("/");
    return { ok: true, data: { imported: inserted.length, skipped } };
  } catch (err) {
    return fail(err);
  }
}

export async function bulkImportSlabs(
  input: z.input<typeof BulkSchema>,
): Promise<ActionResult<{ imported: { cert: string; title: string }[]; skipped: { cert: string; reason: string }[] }>> {
  const parsed = BulkSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const profile = await store.getProfile(userId, email);
    assertFeature(profile.tier, "bulkImport", "Bulk cert import", audience);

    const tokens = parsed.data.rawCerts.split(/[\s,;|]+/).map((t) => t.trim()).filter(Boolean);
    const skipped: { cert: string; reason: string }[] = [];
    const certs: string[] = [];
    for (const t of tokens) {
      const c = normalizeCert(t);
      if (!isValidPsaCert(c)) skipped.push({ cert: t, reason: "Not a valid PSA cert number" });
      else if (certs.includes(c)) skipped.push({ cert: c, reason: "Duplicate in paste" });
      else certs.push(c);
    }
    if (certs.length > BULK_IMPORT_MAX) {
      for (const c of certs.splice(BULK_IMPORT_MAX)) skipped.push({ cert: c, reason: `Over the ${BULK_IMPORT_MAX}-cert batch limit` });
    }

    const existing = await store.listUserSlabs(userId);
    const owned = new Set(existing.map((s) => `${s.grader}:${s.cert_number}`));
    const toImport = certs.filter((c) => {
      if (owned.has(`PSA:${c}`)) {
        skipped.push({ cert: c, reason: "Already in portfolio" });
        return false;
      }
      return true;
    });
    const custody = custodyFrom(parsed.data);
    assertCanAddSlabs(profile.tier, await existingCustodyKeys(store, userId, existing), toImport.map(() => custody), audience);

    // Respect PSA quota: stop cleanly once the daily budget can't cover another lookup.
    const items = [];
    for (const cert of toImport) {
      const remaining = psaCallsRemaining();
      if (Number.isFinite(remaining) && remaining < psaCallsPerLookup() && !certCache.has(cert)) {
        skipped.push({ cert, reason: "PSA daily quota reached — retry tomorrow" });
        continue;
      }
      try {
        const lookup = await resolveCert(store, cert);
        items.push({ lookup, vault: fallbackVaultLocation(custody), custody, cost: parsed.data.defaultCostBasis ?? 0 });
      } catch (err) {
        skipped.push({ cert, reason: errorMessage(err) });
      }
    }

    await saveSlabs(store, userId, items);
    revalidatePath("/");
    return { ok: true, data: { imported: items.map((i) => ({ cert: i.lookup.certNumber, title: i.lookup.title })), skipped } };
  } catch (err) {
    return fail(err);
  }
}

export async function refreshCardQuotes(cardSpecId: string): Promise<ActionResult<{ inserted: number; lowestAsk: number | null; alerts: number }>> {
  const parsed = IdSchema.safeParse(cardSpecId);
  if (!parsed.success) return { ok: false, error: "Invalid card id" };
  try {
    const { store } = await requireSession();
    const [spec] = await store.getCardSpecs([parsed.data]);
    if (!spec) return { ok: false, error: "Card not found" };
    if (spec.last_synced_at) {
      const minsAgo = (Date.now() - Date.parse(spec.last_synced_at)) / 60_000;
      if (minsAgo < MANUAL_REFRESH_COOLDOWN_MIN) {
        return { ok: false, error: `Prices refreshed ${Math.floor(minsAgo)} min ago — try again in ${Math.ceil(MANUAL_REFRESH_COOLDOWN_MIN - minsAgo)} min (protects API quota).` };
      }
    }
    const res = await syncSpecQuotes(store, spec);
    if (!res.ok) return { ok: false, error: res.error ?? "Refresh failed" };
    const triggered = await evaluateWatchAlerts(store, [spec], await store.listFeeRules());
    await notifyTriggeredAlerts(triggered, `manual-${spec.id}-${Date.now()}`);
    revalidatePath("/");
    return { ok: true, data: { inserted: res.inserted, lowestAsk: res.snapshot?.lowest?.allIn ?? null, alerts: triggered.length } };
  } catch (err) {
    return fail(err);
  }
}

export async function updateSlab(input: z.input<typeof UpdateSchema>): Promise<ActionResult<{ slabId: string }>> {
  const parsed = UpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const moving = parsed.data.platform != null || parsed.data.vaultLocation != null;
    const custody = moving ? custodyFrom(parsed.data) : null;
    if (custody) {
      const profile = await store.getProfile(userId, email);
      const others = (await store.listUserSlabs(userId)).filter((s) => s.id !== parsed.data.slabId);
      try {
        assertCanUseLocation(profile.tier, await existingCustodyKeys(store, userId, others), custody, displayLocationLabel(custody), audience);
      } catch (err) {
        return { ok: false, error: errorMessage(err) };
      }
    }
    const patch: Record<string, unknown> = {};
    if (custody) patch.vault_location = fallbackVaultLocation(custody);
    if (parsed.data.costBasis !== undefined) patch.cost_basis = parsed.data.costBasis;
    if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;
    if (parsed.data.myValue !== undefined) patch.my_value = parsed.data.myValue;
    const row = await store.updateUserSlab(userId, parsed.data.slabId, patch);
    if (!row) return { ok: false, error: "Slab not found" };
    if (custody) await persistSlabCustody(store, userId, row.id, custody);
    if (parsed.data.feeOverride && custody && buybackVaultsEnabled()) {
      await store.upsertFeeOverride({
        user_id: userId,
        platform_code: custody.platform,
        custom_name: custody.customName ?? null,
        seller_fee_pct: parsed.data.feeOverride.sellerFeePct ?? null,
        flat_fee: parsed.data.feeOverride.flatFee ?? null,
        shipping_deduction: parsed.data.feeOverride.shippingDeduction ?? null,
        withdrawal_fee: parsed.data.feeOverride.withdrawalFee ?? null,
        notes: parsed.data.feeOverride.notes ?? null,
      });
    }
    revalidatePath("/");
    return { ok: true, data: { slabId: row.id } };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteSlab(slabId: string): Promise<ActionResult<{ deleted: boolean }>> {
  const parsed = IdSchema.safeParse(slabId);
  if (!parsed.success) return { ok: false, error: "Invalid slab id" };
  try {
    const { store, userId } = await requireSession();
    const deleted = await store.deleteUserSlab(userId, parsed.data);
    if (!deleted) return { ok: false, error: "Slab not found" };
    revalidatePath("/");
    return { ok: true, data: { deleted } };
  } catch (err) {
    return fail(err);
  }
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Neutralize spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Tax / cost-basis export (Pro+). */
export async function exportPortfolioCsv(): Promise<ActionResult<{ filename: string; csv: string }>> {
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const data = await buildDashboardData(store, userId, email);
    assertFeature(data.profile.tier, "csvExport", "CSV tax/basis export", audience);

    const header = [
      "cert_number", "grader", "title", "category", "sport_or_game", "year", "set", "card_number", "variant", "grade",
      "vault", "acquired_date", "holding_days", "holding_term", "cost_basis", "market_value", "value_source",
      "fees_current_vault", "net_payout_current_vault", "unrealized_pnl_net", "unrealized_pnl_pct",
      "best_exit_vault", "best_exit_net_after_transfer", "notes",
    ];
    const lines = [header.join(",")];
    for (const s of data.slabs) {
      const held = s.acquired_date ? Math.floor((Date.now() - Date.parse(s.acquired_date)) / 86_400_000) : null;
      const v = s.valuation;
      lines.push(
        [
          s.cert_number, s.grader, s.title, s.spec.category, s.spec.sport_or_game, s.spec.year, s.spec.brand_set, s.spec.card_number,
          s.spec.variant, formatGrade(s.spec.grade), VAULT_LABELS[s.vault_location], s.acquired_date ?? "", held ?? "",
          held == null ? "" : held > 365 ? "long-term" : "short-term", s.cost_basis.toFixed(2), v.grossValue.toFixed(2), v.valueSource,
          (v.netInCurrentVault.feeAmount + v.netInCurrentVault.flatDeductions).toFixed(2), v.netInCurrentVault.netPayout.toFixed(2),
          v.unrealizedPnl.toFixed(2), v.unrealizedPnlPct.toFixed(2), v.exit.best.displayName, v.exit.best.netAfterTransfer.toFixed(2), s.notes ?? "",
        ]
          .map(csvCell)
          .join(","),
      );
    }
    const filename = `slabvault-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
    return { ok: true, data: { filename, csv: lines.join("\n") } };
  } catch (err) {
    return fail(err);
  }
}

export async function loadDemoPortfolio(): Promise<ActionResult<DemoSeedResult>> {
  if (isSupabaseConfigured()) {
    return { ok: false, error: "The demo portfolio is only available in zero-setup demo mode, not on a live Supabase database." };
  }
  try {
    const { store, userId } = await requireSession();
    const result = await seedDemoPortfolio(store, userId);
    revalidatePath("/");
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

/** Clears the notes field on one of the signed-in user's slabs. The slab itself is kept. */
export async function deleteSlabNote(slabId: string): Promise<ActionResult<{ deleted: boolean }>> {
  const parsed = IdSchema.safeParse(slabId);
  if (!parsed.success) return { ok: false, error: "Invalid slab id" };
  try {
    const { store, userId } = await requireSession();
    const { cleared } = await clearUserSlabNote(store, userId, parsed.data);
    if (!cleared) return { ok: false, error: "Slab not found" };
    revalidatePath("/");
    return { ok: true, data: { deleted: true } };
  } catch (err) {
    return fail(err);
  }
}
