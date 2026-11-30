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
  valueSource: QuoteSource | "my_value" | "cost_basis";
  netInCurrentVault: NetLiquidationResult;
  exit: ExitVaultRecommendation;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
}

export interface EnrichedSlab extends UserSlab {
  spec: CardSpec;
  title: string;
  latestQuotes: Partial<Record<QuoteSource, MarketQuote>>;
  valuation: SlabValuation;
  arbitrage: ArbitrageOpportunity | null;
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
  maxVaults: number;
  exitOptimizer: boolean;
  csvExport: boolean;
  arbitrageScanner: boolean;
  bulkImport: boolean;
  spreadAlerts: boolean;
  maxWatchlist: number;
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

// ─── Grade Check (migration 004) ─────────────────────────────────────────────

export type GradeVerdict = "grade_it" | "sell_raw" | "keep";
export type GradeConfidence = "low" | "medium" | "high";
export type GradeCheckStatus = "checked" | "to_grade";

/** Centering on one side, e.g. lrLabel "55/45", tbLabel "60/40". */
export interface CenteringReading {
  lr: [number, number];
  tb: [number, number];
  lrLabel: string;
  tbLabel: string;
  /** The worse of the two axes, as the larger share (e.g. 60 for 60/40). */
  worstPct: number;
  /** Highest grade this centering allows (from config/centering.ts). */
  maxGrade: number;
}

export interface FactorReading {
  score: number;
  notes: string;
}

export interface GradeProbability {
  grade: number;
  /** Whole percent; the distribution sums to 100. */
  pct: number;
}

/** Graded value per PSA grade, keyed "10", "9", ... */
export type GradedValues = Partial<Record<string, number>>;

export interface GradeCheck {
  id: string;
  user_id: string;
  card_name: string;
  year: number | null;
  set_name: string | null;
  card_number: string | null;
  front_image_path: string | null;
  back_image_path: string | null;
  centering_front: CenteringReading | null;
  centering_back: CenteringReading | null;
  corners: FactorReading | null;
  edges: FactorReading | null;
  surface: FactorReading | null;
  grade_distribution: GradeProbability[];
  confidence: GradeConfidence | null;
  raw_value: number;
  graded_values: GradedValues;
  fee: number;
  shipping: number;
  expected_value: number;
  gain: number;
  verdict: GradeVerdict | null;
  status: GradeCheckStatus;
  is_public: boolean;
  created_at: string;
}

export type GradeCheckInsert = Omit<GradeCheck, "id" | "created_at" | "status" | "is_public"> & {
  id?: string;
  created_at?: string;
  status?: GradeCheckStatus;
  is_public?: boolean;
};

export type GradeCheckPatch = Partial<Pick<GradeCheck, "status" | "is_public" | "card_name">>;

/** What the public share page may see: no user_id, no back photo, no fee/shipping. */
export type PublicGradeCheck = Pick<
  GradeCheck,
  | "id"
  | "card_name"
  | "year"
  | "set_name"
  | "card_number"
  | "front_image_path"
  | "centering_front"
  | "centering_back"
  | "corners"
  | "edges"
  | "surface"
  | "grade_distribution"
  | "confidence"
  | "raw_value"
  | "expected_value"
  | "gain"
  | "verdict"
  | "created_at"
>;

export interface UserGradeSettings {
  user_id: string;
  default_fee: number;
  default_shipping: number;
  graded_value_defaults: GradedValues;
  updated_at?: string;
}
