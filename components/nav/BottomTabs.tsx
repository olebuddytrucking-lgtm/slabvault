"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface BottomTab {
  key: string;
  label: string;
  icon: ReactNode;
  href?: string;
  onSelect?: () => void;
  active?: boolean;
}

/** Mobile-only bottom tab bar (hidden ≥768px, where top tabs are used). 56px tall, 48px+ targets. */
export function BottomTabs({ items, tone = "slate" }: { items: BottomTab[]; tone?: "slate" | "gc" }) {
  const bar = tone === "gc" ? "border-gc-border bg-gc-bg/95" : "border-slate-800 bg-slate-950/95";
  const on = tone === "gc" ? "text-gc-gold" : "text-emerald-400";
  const off = tone === "gc" ? "text-gc-muted" : "text-slate-400";
  return (
    <nav aria-label="Main" className={cn("fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur md:hidden", bar)} style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((t) => {
          const cls = cn("flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium [&_svg]:size-5", t.active ? on : off);
          return (
            <li key={t.key}>
              {t.href ? (
                <Link href={t.href} className={cls} aria-current={t.active ? "page" : undefined}>
                  {t.icon}
                  {t.label}
                </Link>
              ) : (
                <button type="button" onClick={t.onSelect} className={cls} aria-current={t.active ? "page" : undefined}>
                  {t.icon}
                  {t.label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
