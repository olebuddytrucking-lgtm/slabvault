"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { VaultDial } from "@/components/home/Logo";
import { NavAutoClose } from "@/components/home/NavAutoClose";
import { btnGold, container } from "@/components/home/ui";
import { useTwa } from "@/components/twa-provider";

const linkCls =
  "flex min-h-12 items-center rounded-lg px-3 text-[15px] text-[#E6EDF3] hover:bg-[#161B22] lg:min-h-0 lg:py-2 lg:text-sm lg:text-[#AEB8C4] lg:hover:bg-transparent lg:hover:text-[#E6EDF3]";

export function Nav({ showDeals, twa = false }: { showDeals: boolean; twa?: boolean }) {
  const hidePurchase = twa || useTwa();
  const links = [
    ...(!hidePurchase ? [{ href: "/#sell", label: "Where to sell" }] : []),
    { href: "/#grade", label: "Grade Check" },
    ...(showDeals && !hidePurchase ? [{ href: "/#deals", label: "Deals" }] : []),
    ...(!hidePurchase ? [{ href: "/#pricing", label: "Pricing" }] : []),
    { href: "/#faq", label: "FAQ" },
    ...(!hidePurchase ? [{ href: "/get", label: "Get the app" }] : []),
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-[#2A313C]/70 bg-[#0A0D12]/90 backdrop-blur">
      <div className={`${container} relative flex h-16 items-center justify-between gap-4`}>
        <Link href="/" className="flex min-h-12 items-center gap-2.5" aria-label="SlabVault home">
          <VaultDial />
          <span className="font-display text-lg font-semibold tracking-tight">SlabVault</span>
        </Link>
        {/* One link list for every screen size (no duplicate links in the page). Below lg it's a CSS-only dropdown. */}
        <nav aria-label="Main" className="flex items-center">
          <input id="vh-nav-toggle" type="checkbox" className="peer sr-only" aria-label="Open menu" />
          <label
            htmlFor="vh-nav-toggle"
            className="flex size-12 cursor-pointer items-center justify-center rounded-xl border border-[#2A313C] text-[#E6EDF3] peer-focus-visible:ring-2 peer-focus-visible:ring-[#F2B544] lg:hidden"
          >
            <Menu className="size-5" aria-hidden />
            <span className="sr-only">Menu</span>
          </label>
          <div data-nav-menu className="absolute right-5 top-16 hidden w-64 flex-col rounded-2xl border border-[#2A313C] bg-[#11161D] p-2 shadow-2xl peer-checked:flex sm:right-8 lg:static lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
            {links.map((l) => (
              <a key={l.href} href={l.href} className={linkCls}>
                {l.label}
              </a>
            ))}
            <Link href="/login" className={linkCls}>Sign in</Link>
            {!hidePurchase && (
            <Link href="/login" className={`${btnGold} mt-1 w-full lg:ml-2 lg:mt-0 lg:min-h-10 lg:w-auto lg:px-4 lg:text-sm`}>Start free</Link>
            )}
          </div>
        </nav>
        <NavAutoClose toggleId="vh-nav-toggle" />
      </div>
    </header>
  );
}
