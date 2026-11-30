"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BellRing, Boxes, ScanLine, Settings, Vault } from "lucide-react";
import { BottomTabs } from "@/components/nav/BottomTabs";
import { NON_AFFILIATION } from "@/config/grade-check";
import { cn } from "@/lib/utils";

/** Frame for Grade Check / upgrade / settings pages: top nav on desktop, bottom tabs on mobile. */
export function GcShell({ children, signedIn = true }: { children: ReactNode; signedIn?: boolean }) {
  const path = usePathname() ?? "";
  const inGc = path.startsWith("/grade-check");
  const desktop = [
    { href: "/", label: "Vault", active: false },
    { href: "/grade-check", label: "Grade Check", active: inGc },
    { href: "/settings", label: "Settings", active: path.startsWith("/settings") },
  ];
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 pb-28 md:pb-12">
      <header className="sticky top-0 z-30 -mx-4 mb-4 flex items-center justify-between border-b border-gc-border bg-gc-bg/90 px-4 py-3 backdrop-blur">
        <Link href={signedIn ? "/" : "/grade-check/demo"} className="flex min-h-12 items-center gap-2" aria-label="SlabVault home">
          <span className="grid size-9 place-items-center rounded-xl bg-gc-gold text-gc-bg"><Vault className="size-5" /></span>
          <span className="font-display text-lg font-semibold">SlabVault</span>
        </Link>
        {signedIn ? (
          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {desktop.map((d) => (
              <Link key={d.href} href={d.href} aria-current={d.active ? "page" : undefined} className={cn("inline-flex min-h-12 items-center rounded-xl px-4 text-sm font-medium", d.active ? "bg-gc-card text-gc-gold" : "text-gc-muted hover:text-gc-text")}>
                {d.label}
              </Link>
            ))}
          </nav>
        ) : (
          <Link href="/login" className="inline-flex min-h-12 items-center rounded-xl px-4 text-sm font-semibold text-gc-gold">Sign in</Link>
        )}
      </header>
      <main>{children}</main>
      <footer className="mt-12 space-y-2 text-center text-xs text-gc-muted">
        <p>{NON_AFFILIATION}</p>
        <nav aria-label="Legal" className="flex justify-center gap-2">
          <Link href="/privacy" className="inline-flex min-h-12 items-center px-3 hover:text-gc-text">Privacy</Link>
          <Link href="/terms" className="inline-flex min-h-12 items-center px-3 hover:text-gc-text">Terms</Link>
          <Link href="/support" className="inline-flex min-h-12 items-center px-3 hover:text-gc-text">Support</Link>
        </nav>
      </footer>
      {signedIn && (
        <BottomTabs
          tone="gc"
          items={[
            { key: "vault", label: "Vault", icon: <Boxes />, href: "/" },
            { key: "gc", label: "Grade Check", icon: <ScanLine />, href: "/grade-check", active: inGc },
            { key: "watch", label: "Watchlist", icon: <BellRing />, href: "/?tab=watchlist" },
            { key: "settings", label: "Settings", icon: <Settings />, href: "/settings", active: path.startsWith("/settings") },
          ]}
        />
      )}
    </div>
  );
}
