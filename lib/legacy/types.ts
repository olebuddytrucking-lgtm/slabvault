export type LegacyDecision = "undecided" | "keep" | "sell";

export interface LegacyHeir {
  id: string;
  user_id: string;
  first_name: string;
  relationship: string;
  email: string | null;
  created_at: string;
  updated_at: string;
}

export interface LegacyEntry {
  id: string;
  user_id: string;
  user_slab_id: string;
  heir_id: string | null;
  decision: LegacyDecision;
  personal_note: string | null;
  note_private: boolean;
  account_email: string | null;
  safe_location: string | null;
  safe_location_private: boolean;
  is_private: boolean;
  created_at: string;
  updated_at: string;
}

export interface LegacySettings {
  user_id: string;
  display_name: string | null;
  family_instructions: string | null;
  attorney_name: string | null;
  attorney_contact: string | null;
  updated_at: string;
}

export type LegacyEntryInput = Pick<
  LegacyEntry,
  "heir_id" | "decision" | "personal_note" | "note_private" | "account_email" | "safe_location" | "safe_location_private" | "is_private"
>;

export type LegacySettingsInput = Pick<LegacySettings, "family_instructions" | "attorney_name" | "attorney_contact">;

/** What the owner may do with Legacy right now. */
export type LegacyAccessMode =
  /** Pro / Flipper: every slab, editable. */
  | "full"
  /** Free, never had more than the preview: up to 3 slabs editable. */
  | "preview"
  /** Free with more planned slabs than the preview (a paid plan lapsed): everything kept and shown read-only. */
  | "lapsed";
