"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookHeart, FileText, Info, Scale, ScrollText } from "lucide-react";
import { LEGACY_PREVIEW_SLABS, LEGACY_TAGLINE } from "@/config/legacy";
import { useTwa } from "@/components/twa-provider";
import type { LegacyAccessMode } from "@/lib/legacy/types";
import { legacyLapsedMessage, legacyPreviewMessage } from "@/lib/tiers";
import { cn } from "@/lib/utils";
import { card, goldBtn } from "@/components/legacy/ui";

export function LegacyFrame({
  active,
  mode,
  available,
  demo,
  children,
}: {
  active: "binder" | "guide" | "split" | "snapshot";
  mode: LegacyAccessMode;
  available: boolean;
  demo: boolean;
  children: React.ReactNode;
}) {
  const twa = useTwa();
  const router = useRouter();
  // Belt and braces: middleware already redirects Play sessions away from /legacy.
  React.useEffect(() => {
    if (twa) router.replace("/");
  }, [twa, router]);
  if (twa) return null;

  const tabs = [
    { key: "binder", href: "/legacy", label: "Binder", icon: BookHeart },
    { key: "guide", href: "/legacy/guide", label: "Heir Guide", icon: ScrollText },
    { key: "split", href: "/legacy/split", label: "Fair Split", icon: Scale },
    { key: "snapshot", href: "/legacy/snapshot", label: "Snapshot", icon: FileText },
  ] as const;

  return (
    <div className="vh min-h-screen pb-20 print:bg-white print:text-black">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <header className="pt-5 print:hidden">
          <Link href="/" className="inline-flex min-h-11 items-center text-[15px] text-[#f2b544] hover:underline">← Back to my portfolio</Link>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-[#e6edf3]">Your Legacy</h1>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-[#aeb8c4]">{LEGACY_TAGLINE.replace(/^Your Legacy\.\s*/, "")}</p>
          <nav aria-label="Legacy" className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {tabs.map((t) => (
              <Link
                key={t.key}
                href={t.href}
                aria-current={active === t.key ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-[15px] font-medium",
                  active === t.key ? "border-[#f2b544] bg-[#f2b544]/10 text-[#f2d28b]" : "border-[#2a313c] text-[#aeb8c4] hover:text-[#e6edf3]",
                )}
              >
                <t.icon className="size-4" />{t.label}
              </Link>
            ))}
          </nav>
        </header>

        <div className="mt-4 space-y-3 print:hidden">
          {!available && (
            <p className={cn(card, "flex items-start gap-2 border-amber-500/40 p-3 text-sm leading-6 text-amber-100")}>
              <Info className="mt-1 size-4 shrink-0 text-amber-300" />
              <span>Legacy storage isn&apos;t switched on yet, so plans can&apos;t be saved on this site. You can look around; the Heir Guide below is built from your slabs as they are now.</span>
            </p>
          )}
          {mode === "preview" && (
            <div className={cn(card, "flex flex-wrap items-center justify-between gap-3 p-3")}>
              <p className="text-sm leading-6 text-[#aeb8c4]">
                <span className="font-semibold text-[#f2d28b]">Free preview.</span> {legacyPreviewMessage(LEGACY_PREVIEW_SLABS)}
              </p>
              {!demo && <Link href="/?plans=1" className={goldBtn}>See plans</Link>}
            </div>
          )}
          {mode === "lapsed" && (
            <div className={cn(card, "flex flex-wrap items-center justify-between gap-3 p-3")}>
              <p className="text-sm leading-6 text-[#aeb8c4]">{legacyLapsedMessage()}</p>
              <Link href="/?plans=1" className={goldBtn}>Renew</Link>
            </div>
          )}
        </div>

        <main className="mt-5">{children}</main>
      </div>
    </div>
  );
}
