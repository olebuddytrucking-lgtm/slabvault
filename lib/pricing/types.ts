// Shared (client + server) shapes for Smart Pricing and the Want List. No server-only imports.
import type { Confidence, CompSource, ValueBasis } from "@/lib/pricing/fairValue";
import type { Grader } from "@/types/database";

/** A sale as the browser sees it: never includes who entered it. */
export interface PublicComp {
  id: string;
  price: number;
  date: string;
  source: CompSource;
  /** True only for the signed-in user's own entries (so they can delete them). */
  mine: boolean;
  outlier: boolean;
  /** Counted in today's value (inside the window, not trimmed, not over the per-person cap). */
  used: boolean;
  /** Sale link: only shown for the user's own entries and automatic sources (never another user's link). */
  url: string | null;
  /** The viewer can report this sale (someone else's entered sale). */
  reportable: boolean;
  /** Only ever set on the viewer's own sales: reports or an admin took it out of every value. */
  hidden: "review" | "removed" | null;
}

export interface PricingSummary {
  /** null when the slab has no card number (no sales-based value possible). */
  cardKey: string | null;
  grader: Grader;
  grade: number;
  value: number | null;
  confidence: Confidence;
  n: number;
  /** Different collectors behind the value (a count only; never who they are). */
  collectors: number;
  windowDays: number;
  basis: ValueBasis;
}

export interface SlabPricing extends PricingSummary {
  comps: PublicComp[];
  myValue: number | null;
  costBasis: number;
  /** Tables not created yet / feature unavailable. */
  available: boolean;
}

export interface WantRow {
  id: string;
  user_id: string;
  card_key: string;
  card_spec_id: string | null;
  subject_name: string;
  year: number | null;
  brand_set: string;
  card_number: string;
  variant: string;
  grader: Grader;
  grade_min: number;
  grade_max: number;
  max_price: number | null;
  notes: string | null;
  created_at: string;
}

export interface WantGradeValue {
  grade: number;
  value: number | null;
  confidence: Confidence;
  n: number;
  collectors: number;
  windowDays: number;
}

export interface WantListItem extends WantRow {
  title: string;
  values: WantGradeValue[];
  /** Threshold that alerts would use today (null = no alerts possible yet). */
  alertThreshold: number | null;
  alertNote: string;
}

export interface WantAlertRow {
  id: string;
  want_id: string;
  listing_title: string;
  listing_price: number;
  threshold: number;
  fair_value: number | null;
  confidence: "high" | "medium" | null;
  why_matched: { field: string; ok: boolean; text: string }[];
  created_at: string;
}

export interface AlertSettings {
  under_value_pct: number;
  email_alerts: boolean;
}

export interface WantListData {
  available: boolean;
  items: WantListItem[];
  alerts: WantAlertRow[];
  settings: AlertSettings;
  limit: number;
  alertsLive: boolean;
  emailsEnabled: boolean;
}
