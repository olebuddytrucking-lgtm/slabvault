"use client";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface TabItem<T extends string> {
  value: T;
  label: React.ReactNode;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
  size = "default",
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  size?: "default" | "sm";
}) {
  return (
    <div role="tablist" className={cn("flex w-full max-w-full flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-1", className)}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md font-medium transition-colors",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
            value === it.value ? "bg-slate-800 text-slate-50 shadow" : "text-slate-400 hover:text-slate-200",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
