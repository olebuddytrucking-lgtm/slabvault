import Link from "next/link";
import { Menu } from "lucide-react";
import { VaultDial } from "@/components/home/Logo";
import { btnGold, container } from "@/components/home/ui";

export function Nav({ showDeals }: { showDeals: boolean }) {
  const links = [
    { href: "#sell", label: "Where to sell" },
    { href: "#grade", label: "Grade Check" },
    ...(showDeals ? [{ href: "#deals", label: "Deals" }] : []),
    { href: "#pricing", label: "Pricing" },
    { href: "#faq", label: "FAQ" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-[#2A313C]/70 bg-[#0A0D12]/90 backdrop-blur">
      <div className={`${container} flex h-16 items-center justify-between gap-4`}>
        <Link href="/" className="flex min-h-12 items-center gap-2.5" aria-label="SlabVault home">
          <VaultDial />
          <span className="font-display text-lg font-semibold tracking-tight">SlabVault</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm text-[#AEB8C4] hover:text-[#E6EDF3]">
              {l.label}
            </a>
          ))}
          <Link href="/login" className="rounded-lg px-3 py-2 text-sm text-[#AEB8C4] hover:text-[#E6EDF3]">Sign in</Link>
          <Link href="/login" className={`${btnGold} ml-2 min-h-10 px-4 text-sm`}>Start free</Link>
        </nav>
        <details className="relative lg:hidden">
          <summary className="flex size-12 cursor-pointer items-center justify-center rounded-xl border border-[#2A313C] text-[#E6EDF3]" aria-label="Open menu">
            <Menu className="size-5" aria-hidden />
          </summary>
          <nav aria-label="Main (mobile)" className="absolute right-0 top-14 w-64 rounded-2xl border border-[#2A313C] bg-[#11161D] p-2 shadow-2xl">
            {links.map((l) => (
              <a key={l.href} href={l.href} className="flex min-h-12 items-center rounded-lg px-3 text-[15px] text-[#E6EDF3] hover:bg-[#161B22]">
                {l.label}
              </a>
            ))}
            <Link href="/login" className="flex min-h-12 items-center rounded-lg px-3 text-[15px] text-[#E6EDF3] hover:bg-[#161B22]">Sign in</Link>
            <Link href="/login" className={`${btnGold} mt-1 w-full`}>Start free</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
