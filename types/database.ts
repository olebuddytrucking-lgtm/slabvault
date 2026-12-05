// ─────────────────────────────────────────────────────────────────────────────
// Canonical domain + database types for SlabVault
// ─────────────────────────────────────────────────────────────────────────────

export const TIERS = ["free", "pro", "flipper"] as const;
export type Tier = (typeof TIERS)[number];

export const CATEGORIES = ["sports", "tcg"] as const;
export type Category = (typeof CATEGORIES)[number];

export const GRADERS = ["PSA", "BGS", "SGC", "CGC"] as const;
export type Grader = (typeof GRADERS)[number];

export const VAULT_CODES = ["psa_vault", "courtyard", "ebay_vault", "fanatics", "physical"] as const;
export type VaultCode = (typeof VAULT_CODES)[number];


/** Type only: the runtime list lives in lib/custody.ts so the extra location names stay out of the browser bundle while the buyback flag is off. */
export type CustodyPlatformCode = "psa_vault" | "courtyard" | "ebay_vault" | "fanatics" | "physical" | "power_packs" | "trove" | "stadium_vault" | "the_collectibles" | "other";


export const QUOTE_SOURCES = [
  "ebay_lowest_bin",
  "ebay_median_comp",
  "courtyard_buyback",
  "psa_offer",
  "fanatics_comp",
] as const;
export type QuoteSource = (typeof QUOTE_SOURCES)[number];

export const QUOTE_TYPES = ["buy_listing", "comp", "instant_buyback"] as const;
export type QuoteType = (typeof QUOTE_TYPES)[number];

export type ArbitrageConfidence = "high" | "medium" | "low";

// ─── Table rows ──────────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  email: string | null;
  tier: Tier;
  stripe_customer_id: string | null;
  created_at: string;
}

export interface CardSpec {
  id: string;
  category: Category;
  sport_or_game: string;
  year: number;
  brand_set: string;
  card_number: string;
  subject_name: string;
  variant: string;
  grader: Grader;
  grade: number;
  pop_count: number | null;
  pop_higher: number | null;
  last_synced_at: string | null;
  /** Cron claim lock (migration 002). */
  sync_in_progress?: string | null;
  created_at?: string;
}

export type CardSpecInsert = Omit<CardSpec, "id" | "created_at" | "last_synced_at"> & {
  id?: string;
  last_synced_at?: string | null;
};

/** The columns that make a spec unique (mirrors card_specs_canonical_key). */
export type CardSpecKey = Pick<
  CardSpec,
  "category" | "sport_or_game" | "year" | "brand_set" | "card_number" | "variant" | "grader" | "grade"
>;

export interface UserSlab {
  id: string;
  user_id: string;
  card_spec_id: string;
  cert_number: string;
  grader: Grader;
  vault_location: VaultCode;
  cost_basis: number;
  acquired_date: string | null;
  front_image_url: string | null;
  back_image_url: string | null;
  notes: string | null;
  /** Owner's own estimate of current value (migration 003, nullable). */
  my_value?: number | null;
  created_at: string;
}

export type UserSlabInsert = Omit<UserSlab, "id" | "created_at"> & { id?: string; created_at?: string };


export interface UserSlabCustody {
  id: string;
  user_id: string;
  user_slab_id: string;
  platform_code: CustodyPlatformCode;
  custom_name: string | null;
  underlying_vault_code: VaultCode | null;
  fees_known: boolean;
  created_at: string;
  updated_at: string;
}

export type UserSlabCustodyInsert = Omit<UserSlabCustody, "id" | "created_at" | "updated_at"> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
};

export interface UserCustodyFeeOverride {
  id: string;
  user_id: string;
  platform_code: CustodyPlatformCode;
  custom_name: string | null;
  seller_fee_pct: number | null;
  flat_fee: number | null;
  shipping_deduction: number | null;
  withdrawal_fee: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type UserCustodyFeeOverrideInsert = Omit<UserCustodyFeeOverride, "id" | "created_at" | "updated_at"> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
};


export interface MarketQuote {
  id: string;
  card_spec_id: string;
  source: QuoteSource;
  quote_type: QuoteType;
  price: number;
  shipping_cost: number;
  listing_url: string | null;
  external_item_id: string | null;
  recorded_at: string;
}

export type MarketQuoteInsert = Omit<MarketQuote, "id" | "recorded_at"> & { id?: string; recorded_at?: string };

export interface VaultFeeRule {
  vault_code: VaultCode;
  display_name: string;
  seller_fee_pct: number;
  high_value_threshold: number | null;
  high_value_fee_pct: number | null;
  flat_fee: number;
  shipping_deduction: number;
  withdrawal_fee: number;
  /**
   * Optional (config/fees.ts supplies them when a DB row doesn't). false = the platform is not taking new
   * cards, so SlabVault won't rank it as a place to move a slab and sell.
   */
  accepting_new_cards?: boolean;
  /** Optional % of the slab's value charged to take it OUT of this location (e.g. Fanatics retrieval). */
  withdrawal_fee_pct?: number;
}

export interface WatchlistAlert {
  id: string;
  user_id: string;
  card_spec_id: string;
  target_max_buy_price: number | null;
  min_arbitrage_spread: number | null;
  is_active: boolean;
  last_triggered_at: string | null;
  created_at?: string;
}

export type WatchlistAlertInsert = Omit<WatchlistAlert, "id" | "last_triggered_at" | "created_at"> & {
  id?: string;
};

/** Row shape of the `arbitrage_opportunities` SQL view. */
export interface ArbitrageOpportunityRow {
  card_spec_id: string;
  category: Category;
  sport_or_game: string;
  year: number;
  brand_set: string;
  card_number: string;
  subject_name: string;
  variant: string;
  grader: Grader;
  grade: number;
  buy_price: number;
  buy_shipping: number;
  buy_all_in: number;
  listing_url: string | null;
  external_item_id: string | null;
  exit_source: QuoteSource;
  exit_gross: number;
  exit_vault: VaultCode;
  net_exit: number;
  net_spread: number;
  roi_pct: number;
  confidence: ArbitrageConfidence;
}

// ─── Service / view-model types ──────────────────────────────────────────────

export interface NetLiquidationResult {
  grossValue: number;
  feePct: number;
  feeAmount: number;
  flatDeductions: number;
  netPayout: number;
  effectiveTakeHomePct: number;
}

export interface ExitVaultOption extends NetLiquidationResult {
  vaultCode: VaultCode;
  displayName: string;
  transferCost: number;
  netAfterTransfer: number;
  isCurrent: boolean;
  /** false = not accepting new cards: shown in the comparison but never ranked as a move-and-sell option. */
  available: boolean;
  unavailableReason: string | null;
  /** Plain-words note about what is inside `transferCost` (e.g. PSA's early-withdrawal fee and the after-90-days amount). */
  transferNote?: string | null;
}

export interface ExitVaultRecommendation {
  currentVault: VaultCode;
  current: ExitVaultOption;
  best: ExitVaultOption;
  options: ExitVaultOption[];
  /** Extra $ gained by moving to `best` instead of selling where it sits. */
  upliftVsCurrent: number;
  shouldMove: boolean;
}

export interface ArbitrageExit {
  source: QuoteSource;
  quoteType: QuoteType;
  exitVault: VaultCode;
  grossPrice: number;
  feeAmount: number;
  inboundShipping: number;
  netExit: number;
}

export interface ArbitrageOpportunity {
  cardSpecId: string;
  spec: CardSpec;
  title: string;
  buyPrice: number;
  buyShipping: number;
  buyAllIn: number;
  buyUrl: string | null;
  bestExit: ArbitrageExit;
  exits: ArbitrageExit[];
  netSpread: number;
  roiPct: number;
  confidence: ArbitrageConfidence;
  /** True when it clears the feed thresholds (net_spread > $15 and roi > 12%). */
  qualifies: boolean;
  ownedByUser: boolean;
  onWatchlist: boolean;
}

export interface SlabValuation {
  grossValue: number;
  valueSource: QuoteSource | "sales" | "own_sales" | "my_value" | "cost_basis";
  netInCurrentVault: NetLiquidationResult;
  exit: ExitVaultRecommendation;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  /** false = do not use netInCurrentVault as a real payout (fees unknown, enter your own). */
  feesKnown: boolean;
}

export interface EnrichedSlab extends UserSlab {
  spec: CardSpec;
  title: string;
  latestQuotes: Partial<Record<QuoteSource, MarketQuote>>;
  valuation: SlabValuation;
  /** Grade-isolated sales value + confidence (migration 010). Null when smart pricing is unavailable. */
  pricing?: import("@/lib/pricing/types").PricingSummary | null;
  arbitrage: ArbitrageOpportunity | null;
  /** Source of truth for the display location when migration 013 exists. */
  custody: UserSlabCustody | null;
  displayLocationKey: string;
  displayLocationLabel: string;
  feeSourceVault: VaultCode | null;
  feeOverride: UserCustodyFeeOverride | null;
}

export interface PortfolioHistoryPoint {
  date: string; // YYYY-MM-DD
  gross: number;
  net: number;
  cost: number;
}

export interface PortfolioKpis {
  totalGross: number;
  totalNet: number;
  totalCost: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  activeArbitrageSpreads: number;
  slabCount: number;
  optimizerUpliftTotal: number;
  /** Net take-home if every slab is sold at its best-exit vault. */
  bestExitNet: number;
  /** Vault label that accounts for the most optimal-exit net, or null if none. */
  bestExitLabel: string | null;
}

export interface AllocationSlice {
  key: string;
  label: string;
  value: number;
  count: number;
}

export interface WatchlistItem extends WatchlistAlert {
  spec: CardSpec;
  title: string;
  lowestAsk: number | null;
  lowestAskUrl: string | null;
  currentSpread: number | null;
  isTriggered: boolean;
}

export interface TierLimits {
  maxSlabs: number;
  /** One-tap insurance PDF of the whole collection. */
  insuranceReport: boolean;
  maxVaults: number;
  exitOptimizer: boolean;
  csvExport: boolean;
  arbitrageScanner: boolean;
  bulkImport: boolean;
  spreadAlerts: boolean;
  maxWatchlist: number;
  /** Want-list cards (same numbers as the watchlist: 3 / 25 / unlimited). */
  maxWantList: number;
  /** Legacy Mode (website only): Free gets a 3-slab preview, paid plans every slab. */
  legacy: "preview" | "full";
  legacyPreviewSlabs: number;
}

export interface DashboardData {
  mode: "supabase" | "memory";
  profile: Profile;
  limits: TierLimits;
  feeRules: VaultFeeRule[];
  slabs: EnrichedSlab[];
  kpis: PortfolioKpis;
  byVault: AllocationSlice[];
  byCategory: AllocationSlice[];
  history: PortfolioHistoryPoint[];
  arbitrage: ArbitrageOpportunity[];
  watchlist: WatchlistItem[];
  specsForWatch: { id: string; title: string }[];
  integrations: { psa: boolean; ebay: boolean; stripe: boolean; supabase: boolean };
  billing: {
    enabled: boolean;
    /** Stripe Price IDs (public, not secret). Null → the plan code is sent and a Payment Link is used. */
    prices: { pro: string | null; flipper: string | null };
    canManage: boolean;
  };
  quoteHistory: Record<string, MarketQuote[]>;
  /** Gross value vs cost basis, per vault location (portfolio dashboard). */
  locations: LocationBreakdown[];
  /** Value - cost (gross, before selling fees). */
  grossGain: { value: number; cost: number; gain: number; gainPct: number };
  /** Daily snapshots (migration 005). `available: false` until the table exists. */
  snapshots: { available: boolean; points: SnapshotPoint[] };
  /** False until migration 010 (price_comps etc.) exists. */
  pricingAvailable?: boolean;
}

// ─── Portfolio snapshots (migration 005) ─────────────────────────────────────

export interface PortfolioSnapshot {
  user_id: string;
  snapshot_date: string; // YYYY-MM-DD (UTC)
  total_value: number;
  total_cost: number;
  slab_count: number;
  by_vault: Partial<Record<VaultCode, number>>;
  created_at?: string;
}

export interface SnapshotPoint {
  date: string;
  value: number;
  cost: number;
  /** True for today's point computed live (not yet stored). */
  live?: boolean;
}

export interface LocationBreakdown {
  key: VaultCode | string;
  label: string;
  count: number;
  value: number;
  cost: number;
  gain: number;
  gainPct: number;
  /** Share of total value, 0–100. */
  share: number;
}

// ─── PSA lookup result (pre-save preview) ────────────────────────────────────

export interface CertLookupResult {
  certNumber: string;
  grader: Grader;
  spec: CardSpecInsert;
  title: string;
  frontImageUrl: string | null;
  backImageUrl: string | null;
  autographGrade: string | null;
  source: "psa_api" | "mock" | "cache" | "manual";
}

export interface ExtensionToken {
  id: string;
  user_id: string;
  token_hint: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };
