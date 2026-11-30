"use client";
import { PRICE_GRADES } from "@/config/grade-check";

export interface PriceForm {
  name: string;
  year: string;
  setName: string;
  cardNumber: string;
  raw: string;
  graded: Record<string, string>;
  fee: string;
  shipping: string;
}

export const toNum = (s: string) => {
  const n = Number(String(s).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const input = "min-h-12 w-full rounded-xl border border-gc-border bg-gc-bg px-3 text-[15px] text-gc-text placeholder:text-gc-muted/70 focus:border-gc-gold focus:outline-none";

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-gc-muted">{label}</label>
      {children}
    </div>
  );
}

/** Card details + manual prices (ManualPriceSource). Graded prices default to the user's last ones. */
export function PriceFields({ value, onChange, idPrefix = "gc" }: { value: PriceForm; onChange: (v: PriceForm) => void; idPrefix?: string }) {
  const set = <K extends keyof PriceForm>(k: K, v: PriceForm[K]) => onChange({ ...value, [k]: v });
  const id = (s: string) => `${idPrefix}-${s}`;
  return (
    <div className="space-y-5">
      <fieldset className="space-y-3">
        <legend className="text-base font-semibold">The card</legend>
        <Field id={id("name")} label="Card name">
          <input id={id("name")} className={input} value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Charizard Holo" autoComplete="off" maxLength={120} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field id={id("year")} label="Year">
            <input id={id("year")} className={input} inputMode="numeric" value={value.year} onChange={(e) => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="1999" />
          </Field>
          <Field id={id("set")} label="Set">
            <input id={id("set")} className={input} value={value.setName} onChange={(e) => set("setName", e.target.value)} placeholder="Base Set" maxLength={120} />
          </Field>
          <Field id={id("num")} label="Number">
            <input id={id("num")} className={input} value={value.cardNumber} onChange={(e) => set("cardNumber", e.target.value)} placeholder="4/102" maxLength={40} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-base font-semibold">Recent sale prices</legend>
        <p className="text-xs text-gc-muted">Check recent sold listings and type what you see. Skip any grade you don&apos;t know; we use the next grade down.</p>
        <Field id={id("raw")} label="Sells raw for ($)">
          <input id={id("raw")} className={input} inputMode="decimal" value={value.raw} onChange={(e) => set("raw", e.target.value)} placeholder="0" />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          {PRICE_GRADES.map((g) => (
            <Field key={g} id={id(`g${g}`)} label={`PSA ${g} ($)`}>
              <input id={id(`g${g}`)} className={input} inputMode="decimal" value={value.graded[String(g)] ?? ""} onChange={(e) => set("graded", { ...value.graded, [String(g)]: e.target.value })} placeholder="—" />
            </Field>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-base font-semibold">Your costs</legend>
        <Field id={id("fee")} label="Grading fee ($)">
          <input id={id("fee")} className={input} inputMode="decimal" value={value.fee} onChange={(e) => set("fee", e.target.value)} />
        </Field>
        <Field id={id("ship")} label="Shipping & insurance ($)">
          <input id={id("ship")} className={input} inputMode="decimal" value={value.shipping} onChange={(e) => set("shipping", e.target.value)} />
        </Field>
      </fieldset>
    </div>
  );
}

export function gradedFromForm(graded: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(graded)) {
    const n = toNum(v);
    if (n > 0) out[k] = n;
  }
  return out;
}
