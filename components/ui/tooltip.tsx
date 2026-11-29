import * as React from "react";
import { cn } from "@/lib/utils";

/** CSS-only hover/focus tooltip. */
export function Tooltip({ content, children, className, side = "top" }: { content: React.ReactNode; children: React.ReactNode; className?: string; side?: "top" | "bottom" | "left" }) {
  return (
    <span className="group/tt relative inline-flex" tabIndex={0}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-40 hidden w-max max-w-72 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-left text-xs font-normal text-slate-200 shadow-xl group-hover/tt:block group-focus/tt:block",
          side === "top" && "bottom-full left-1/2 mb-2 -translate-x-1/2",
          side === "bottom" && "top-full left-1/2 mt-2 -translate-x-1/2",
          side === "left" && "right-full top-1/2 mr-2 -translate-y-1/2",
          className,
        )}
      >
        {content}
      </span>
    </span>
  );
}
