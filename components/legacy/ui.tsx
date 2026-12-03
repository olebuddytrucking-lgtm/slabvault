"use client";
// Small Legacy UI pieces: dark/gold theme, 16px inputs (no mobile zoom), 44px controls.
import * as React from "react";
import { AlertTriangle, Lock, X } from "lucide-react";
import { NEVER_PASSWORDS_HINT } from "@/config/legacy";
import { scanForSecrets } from "@/lib/legacy/secret-scan";
import { cn } from "@/lib/utils";

export const GOLD = "#f2b544";

export const goldBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#f2b544] px-4 text-[15px] font-semibold text-[#0a0d12] hover:bg-[#ffd27a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f2b544] disabled:opacity-50 disabled:pointer-events-none [&_svg]:size-4";
export const ghostBtn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#2a313c] bg-[#11161d] px-4 text-[15px] font-medium text-[#e6edf3] hover:border-[#f2b544]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f2b544] disabled:opacity-50 [&_svg]:size-4";
export const card = "rounded-2xl border border-[#2a313c] bg-[#11161d]";

const fieldCls =
  "w-full rounded-xl border border-[#2a313c] bg-[#0a0d12] px-3 text-base text-[#e6edf3] placeholder:text-[#7d8894] focus:border-[#f2b544]/70 focus:outline-none focus:ring-2 focus:ring-[#f2b544]/25 disabled:opacity-60";

export function useSecretWarning(value: string): boolean {
  const [blocked, setBlocked] = React.useState(() => scanForSecrets(value).blocked);
  React.useEffect(() => {
    const t = setTimeout(() => setBlocked(scanForSecrets(value).blocked), 250);
    return () => clearTimeout(t);
  }, [value]);
  return blocked;
}

export function SecretWarning() {
  return (
    <p role="alert" className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm leading-5 text-amber-100">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
      <span>
        This looks like a password or a combination. Please don&apos;t write those here. Tell your family where to find it instead, e.g. &lsquo;in the blue folder in the home safe.&rsquo;{" "}
        <a className="underline" href="/support">Wrong? Tell us</a>
      </span>
    </p>
  );
}

export function SecretField({
  id,
  label,
  value,
  onChange,
  max,
  multiline,
  placeholder,
  hint,
  type = "text",
  disabled,
  onBlocked,
  rows,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  multiline?: boolean;
  placeholder?: string;
  hint?: string;
  type?: "text" | "email";
  disabled?: boolean;
  onBlocked?: (id: string, blocked: boolean) => void;
  rows?: number;
}) {
  const blocked = useSecretWarning(value);
  React.useEffect(() => onBlocked?.(id, blocked), [id, blocked, onBlocked]);
  const describedBy = `${id}-hint`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-[#e6edf3]">{label}</label>
      {multiline ? (
        <textarea id={id} value={value} maxLength={max} rows={rows ?? 4} placeholder={placeholder} disabled={disabled} aria-describedby={describedBy} aria-invalid={blocked} onChange={(e) => onChange(e.target.value)} className={cn(fieldCls, "min-h-28 py-2.5 leading-6")} />
      ) : (
        <input id={id} type={type} value={value} maxLength={max} placeholder={placeholder} disabled={disabled} aria-describedby={describedBy} aria-invalid={blocked} autoComplete="off" onChange={(e) => onChange(e.target.value)} className={cn(fieldCls, "h-11")} />
      )}
      <div id={describedBy} className="mt-1 flex items-start justify-between gap-3 text-[13px] leading-5">
        <span className="text-[#e8c77a]">
          {hint ? <span className="block text-[#c9b27a]">{hint}</span> : null}
          {NEVER_PASSWORDS_HINT}
        </span>
        <span className="shrink-0 tabular-nums text-[#7d8894]">{value.length}/{max}</span>
      </div>
      {blocked && <SecretWarning />}
    </div>
  );
}

export function Toggle({ id, checked, onChange, label, sub, disabled }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <label htmlFor={id} className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-[#2a313c] bg-[#0d1117] px-3 py-2.5", disabled && "opacity-60")}>
      <input id={id} type="checkbox" className="mt-1 size-5 shrink-0 accent-[#f2b544]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[15px] text-[#e6edf3]">{label}</span>
        {sub && <span className="block text-[13px] text-[#9ba7b4]">{sub}</span>}
      </span>
    </label>
  );
}

export function PrivateChip({ children = "Private" }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#f2b544]/40 px-2 py-0.5 text-xs text-[#f2d28b]">
      <Lock className="size-3" />{children}
    </span>
  );
}

/** Bottom sheet below 640px; right-side sheet from 640px. Pure CSS switch, so folding a Fold5 keeps state. */
export function Sheet({ open, onClose, title, children, footer, labelledBy }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; labelledBy?: string }) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  const hid = labelledBy ?? "legacy-sheet-title";
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby={hid}>
      <button aria-label="Close" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 top-[3vh] flex flex-col rounded-t-3xl border-t border-[#2a313c] bg-[#0d1117] shadow-2xl animate-fade-in sm:inset-y-0 sm:left-auto sm:right-0 sm:top-0 sm:w-[30rem] sm:rounded-none sm:border-l sm:border-t-0 sm:animate-slide-in-right">
        <div className="flex items-center justify-between gap-3 border-b border-[#2a313c] px-4 py-3">
          <h2 id={hid} className="text-lg font-semibold text-[#e6edf3]">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="inline-flex size-11 items-center justify-center rounded-xl text-[#9ba7b4] hover:bg-[#161b22]"><X className="size-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="sticky bottom-0 border-t border-[#2a313c] bg-[#0d1117] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
