/**
 * Legacy secret scan. Never store passwords, PINs, safe combinations, 2FA or
 * recovery codes, card numbers or SSNs in the Legacy binder.
 *
 * Pure function, used three ways:
 *  1. live in each field (warning while typing),
 *  2. authoritatively in every server action before any write (hard block, no "save anyway"),
 *  3. at render time (maskSecrets) so an older bad row can never be shown.
 *
 * Only the rule id is ever logged, never the text.
 */

export type SecretRule =
  | "keyword_value"
  | "dial_combo"
  | "bare_pin"
  | "recovery_code"
  | "seed_phrase"
  | "high_entropy"
  | "url_credentials"
  | "card_number"
  | "ssn";

export interface SecretScanResult {
  blocked: boolean;
  rule: SecretRule | null;
}

const OK: SecretScanResult = { blocked: false, rule: null };
const hit = (rule: SecretRule): SecretScanResult => ({ blocked: true, rule });

const KEYWORD =
  /\b(pass\s?words?|pass\s?codes?|pass\s?phrases?|passkey|pwd|pw|pins?|combos?|combinations?|codes?|2fa|mfa|otp|authenticator|recovery(?:\s+codes?)?|backup\s+codes?|seed\s+phrase|security\s+answers?|log\s?ins?|unlock)\b/gi;

/** Words that start a "where to find it" sentence, not a secret value. */
const WHERE_WORDS = new Set([
  "in", "inside", "at", "on", "under", "behind", "with", "kept", "stored", "written", "saved", "taped", "the", "a", "an", "my",
  "our", "his", "her", "their", "ask", "see", "check", "find", "look", "call", "talk", "is", "are", "was", "lives", "goes",
  "known", "only", "not", "never", "same", "manager", "app", "book", "folder", "drawer", "envelope", "binder", "phone",
  "notebook", "desk", "safe", "box", "wallet", "vault", "by", "from", "for", "to", "and", "or", "if", "it", "that", "this",
  "there", "here", "too", "also", "please", "sealed", "locked", "held", "on", "off", "enabled", "set", "turned", "required",
  "needed", "email", "e-mail", "text", "sms", "key", "keys", "card", "cards", "letter", "will",
]);

const CODE_CONTEXT_OK = /\b(cert|certification|serial|zip|postal|area|promo|coupon|tracking|item|card|set|product|sku|upc|bar|qr|country|discount|referral|dress|source)\s*$/i;

function tokensAfter(text: string, index: number, n: number): string[] {
  const rest = text.slice(index);
  // Stop at the end of the sentence or clause.
  const clause = rest.split(/[.;!?](?=\s|$)|\n|,\s/)[0] ?? "";
  return clause.split(/\s+/).filter(Boolean).slice(0, n);
}

const stripPunct = (t: string) => t.replace(/^[("'“‘\[]+|[)"'”’\],:]+$/g, "");
const isEmail = (t: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(t);
const isUrl = (t: string) => /^(https?:\/\/|www\.)/i.test(t);
const hasDigit = (t: string) => /\d/.test(t);
const looksSecretValue = (t: string) => {
  const s = stripPunct(t);
  if (!s || isEmail(s) || isUrl(s)) return false;
  if (/^\$?\d{1,3}(,\d{3})*(\.\d{2})?$/.test(s) && s.startsWith("$")) return false; // a price
  if (hasDigit(s) && s.replace(/\D/g, "").length >= 3) return true;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s.slice(1))) return true; // mixed case inside the word
  if (/[!#%^&*_+=~|<>{}]/.test(s) && s.length >= 4) return true;
  return false;
};

function ruleKeywordValue(text: string): boolean {
  KEYWORD.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = KEYWORD.exec(text))) {
    const key = m[0].toLowerCase();
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    if (/^codes?$/.test(key) && CODE_CONTEXT_OK.test(before)) continue;
    const after = text.slice(m.index + m[0].length);
    const sep = /^\s*(:|=|-(?=\s)|is\b|are\b|was\b)/i.exec(after);
    const startIdx = m.index + m[0].length + (sep ? sep[0].length : 0);
    const toks = tokensAfter(text, startIdx, 4);
    if (sep && /[:=]/.test(sep[1] ?? "")) {
      const first = stripPunct(toks[0] ?? "");
      if (first && !isEmail(first) && !WHERE_WORDS.has(first.toLowerCase())) {
        // "password: hunter2", "PIN = 4821", "pass phrase: Blue Horse 77": an explicit label followed by a value.
        return true;
      }
    } else if (sep) {
      // "password is sunshine" / "pin is 4821"
      const first = stripPunct(toks[0] ?? "");
      if (first && !isEmail(first) && !WHERE_WORDS.has(first.toLowerCase()) && (looksSecretValue(first) || toks.length === 1)) return true;
    }
    // "pin 4821", "password hunter2", "the safe code 12 34 56" (a secret-looking token within 4 words)
    for (const t of toks) {
      const s = stripPunct(t);
      if (WHERE_WORDS.has(s.toLowerCase()) && !hasDigit(s)) continue;
      if (/^(19|20)\d{2}(s)?$/.test(s) || /^'\d{2}s?$/.test(s)) continue; // a year, not a secret
      if (looksSecretValue(t)) return true;
    }
  }
  return false;
}

const LOCK_WORDS = /\b(safe|lock|locks|dial|turn|turns|combo|combination|padlock|lockbox|spin)\b/i;

function ruleDialCombo(text: string): boolean {
  if (/\b(r(ight)?|l(eft)?)\s*\.?\s*\d{1,3}\s*,?\s*(r(ight)?|l(eft)?)\s*\.?\s*\d{1,3}\b/i.test(text)) return true;
  if (!LOCK_WORDS.test(text)) return false;
  const groups = /\b\d{1,3}(\s*[-–—/.]\s*|\s+)\d{1,3}((\s*[-–—/.]\s*|\s+)\d{1,3}){0,2}\b/g;
  let g: RegExpExecArray | null;
  while ((g = groups.exec(text))) {
    // Prices ("$45 50") and years are not combos; dates near "safe" still are (a combo hidden as a date is a combo).
    if (text[g.index - 1] === "$") continue;
    const window = text.slice(Math.max(0, g.index - 60), g.index + g[0].length + 60);
    if (LOCK_WORDS.test(window)) return true;
  }
  return false;
}

function ruleBarePin(text: string): boolean {
  const re = /\b(safe|lock|code|pin|passcode|lockbox|padlock|keypad)\b\s*(is|:|=|-)?\s*#?\s*(\d{4,8})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    if (/^code$/i.test(m[1] ?? "") && CODE_CONTEXT_OK.test(before)) continue;
    return true;
  }
  return false;
}

function ruleRecovery(text: string): boolean {
  if (/\b[a-z0-9]{4,5}(-[a-z0-9]{4,5}){2,4}\b/i.test(text)) {
    const m = /\b[a-z0-9]{4,5}(-[a-z0-9]{4,5}){2,4}\b/i.exec(text)!;
    // Phone-like "480-555-1234" is 3-3-4 and doesn't match; all-digit groups of 4 are card-like, also blocked.
    if (m) return true;
  }
  const words = text.split(/\s+/).map(stripPunct);
  const hexish = words.filter((w) => /^[a-z0-9]{8,10}$/i.test(w) && /\d/.test(w) && /[a-z]/i.test(w));
  if (hexish.length >= 2) return true;
  const codeLike = words.filter((w) => /^[a-z0-9]{5,10}$/i.test(w) && /\d/.test(w));
  if (codeLike.length >= 8) return true;
  return false;
}

const STOP = new Set(["the", "and", "a", "an", "to", "of", "in", "i", "he", "she", "we", "my", "me", "with", "this", "that", "is", "was", "it", "for", "on", "at", "his", "her", "our", "you", "your", "they", "them", "from", "when", "but", "so", "as", "be", "had", "has", "have", "did", "do", "us"]);

function ruleSeed(text: string): boolean {
  const words = text.trim().split(/\s+/);
  let run = 0;
  let stops = 0;
  for (const w of words) {
    if (/^[a-z]{3,8}$/.test(w)) {
      run++;
      if (STOP.has(w)) stops++;
      if (run >= 12 && stops <= 1) return true;
    } else if (STOP.has(w.toLowerCase()) && /^[a-z]+$/.test(w)) {
      run++;
      stops++;
    } else {
      run = 0;
      stops = 0;
    }
  }
  if (/\b(seed|recovery|mnemonic|secret)\s+(phrase|words)\b/i.test(text)) {
    const plain = text.split(/\s+/).filter((w) => /^[a-z]{3,8}[,]?$/.test(w));
    if (plain.length >= 8) return true;
  }
  return false;
}

function ruleHighEntropy(text: string): boolean {
  for (const raw of text.split(/\s+/)) {
    const t = stripPunct(raw);
    if (t.length < 12 || isEmail(t) || isUrl(t)) continue;
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(t)).length;
    if (classes === 4) return true;
    if (classes === 3 && t.length >= 16 && /\d/.test(t) && /[a-z]/.test(t)) return true;
    if (/^[A-Za-z0-9+/_-]{24,}={0,2}$/.test(t) && /\d/.test(t) && /[a-z]/.test(t) && /[A-Z]/.test(t)) return true;
  }
  return false;
}

function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function ruleCard(text: string): boolean {
  const re = /\b\d(?:[ -]?\d){12,18}\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const d = m[0].replace(/\D/g, "");
    if (d.length >= 13 && d.length <= 19 && luhn(d) && !/^(\d)\1+$/.test(d)) return true;
  }
  return false;
}

/** Scan one free-text value. Empty → not blocked. */
export function scanForSecrets(input: string | null | undefined): SecretScanResult {
  const text = (input ?? "").normalize("NFKC");
  if (!text.trim()) return OK;
  if (/[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i.test(text)) return hit("url_credentials");
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(text)) return hit("ssn");
  if (ruleCard(text)) return hit("card_number");
  if (ruleDialCombo(text)) return hit("dial_combo");
  if (ruleBarePin(text)) return hit("bare_pin");
  if (ruleKeywordValue(text)) return hit("keyword_value");
  if (ruleRecovery(text)) return hit("recovery_code");
  if (ruleSeed(text)) return hit("seed_phrase");
  if (ruleHighEntropy(text)) return hit("high_entropy");
  return OK;
}

/** Scan many fields; returns the first field that is blocked. */
export function scanFields(fields: Record<string, string | null | undefined>): { field: string; rule: SecretRule } | null {
  for (const [field, value] of Object.entries(fields)) {
    const r = scanForSecrets(value);
    if (r.blocked && r.rule) return { field, rule: r.rule };
  }
  return null;
}

export const MASKED_TEXT = "[hidden: looked like a password]";

/** Render-time belt and braces: never show a value that looks like a secret. */
export function maskSecrets(value: string | null | undefined): string | null {
  if (value == null) return null;
  return scanForSecrets(value).blocked ? MASKED_TEXT : value;
}
