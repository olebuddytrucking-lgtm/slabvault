import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap", {
  variants: {
    variant: {
      default: "border-slate-700 bg-slate-800 text-slate-200",
      gain: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
      loss: "border-rose-500/40 bg-rose-500/10 text-rose-300",
      vault: "border-amber-500/40 bg-amber-500/10 text-amber-300",
      grade: "border-red-500/50 bg-red-600/90 text-white",
      info: "border-sky-500/40 bg-sky-500/10 text-sky-300",
      tcg: "border-pink-500/40 bg-pink-500/10 text-pink-300",
      muted: "border-slate-800 bg-slate-900 text-slate-400",
    },
  },
  defaultVariants: { variant: "default" },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
