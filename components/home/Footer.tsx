import Link from "next/link";
import { PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/constants";
import { VaultDial } from "@/components/home/Logo";
import { container } from "@/components/home/ui";

export function Footer() {
  return (
    <footer className="border-t border-[#2A313C] bg-[#0A0D12]">
      <div className={`${container} grid grid-cols-1 gap-8 py-12 md:grid-cols-[1.4fr_1fr]`}>
        <div className="space-y-3 text-sm text-[#9BA7B4]">
          <p className="flex items-center gap-2 text-[#E6EDF3]"><VaultDial className="size-6" /> <span className="font-display font-semibold">SlabVault</span></p>
          <p>SlabVault · Operated by Trever Guilbeau Consulting LLC, an Arizona LLC · Adults 18+ · Not financial advice</p>
          <p>
            Support: <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[#E6EDF3] underline-offset-4 hover:underline">{SUPPORT_EMAIL}</a>
            <span aria-hidden="true"> · </span>
            Privacy: <a href={`mailto:${PRIVACY_EMAIL}`} className="text-[#E6EDF3] underline-offset-4 hover:underline">{PRIVACY_EMAIL}</a>
          </p>
          <p className="max-w-xl text-xs leading-5">
            SlabVault isn&apos;t affiliated with PSA, eBay, Courtyard or Fanatics. Some links are paid links: SlabVault may earn a commission at no extra cost to you.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap content-start gap-x-6 gap-y-1 text-sm md:justify-end">
          {([["/get", "Get the app"], ["/privacy", "Privacy"], ["/terms", "Terms"], ["/support", "Support"], ["/calculator", "Fee calculator"]] as const).map(([href, label]) => (
            <Link key={href} href={href} className="inline-flex min-h-12 items-center text-[#AEB8C4] hover:text-[#E6EDF3]">{label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
