import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { FANATICS_BEST_LABEL, FEES_LAST_CHECKED, MOVE_IN_ESTIMATE_LABEL, NOT_ACCEPTING_LABEL, PLATFORM_FEES, PLATFORM_ORDER, tierRuleText } from "@/config/fees";
import { sellExample, SELL_EXAMPLE } from "@/components/home/sell-math";
import { formatUsd } from "@/lib/utils";
import { container, eyebrow, h2, section } from "@/components/home/ui";
import { EbayFeeSource } from "@/components/fees/EbayFeeSource";

const EXAMPLE_PRICE = SELL_EXAMPLE.price;
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Same fee engine and fee rules as /calculator (findOptimalExitVault + config/fees.ts). Nothing hard-coded. */
export function SellSection() {
  const { rec, headlineDollars } = sellExample();
  const max = Math.max(...rec.options.filter((o) => o.available).map((o) => o.netAfterTransfer), 1);
  return (
    <section id="sell" className={`${section} scroll-mt-20`}>
      <div className={`${container} grid grid-cols-1 gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center`}>
        <div>
          <p className={eyebrow}>Best place to sell</p>
          <h2 className={h2}>Same slab. Up to {formatUsd(headlineDollars, { whole: true })} more in your pocket.</h2>
          <p className="mt-4 max-w-md text-[17px] leading-7 text-[#AEB8C4]">
            Seller fees, tiers, shipping and the cost of moving a slab all change what you take home. SlabVault does the math for every slab you own.
          </p>
          <Link href="/calculator" className="mt-6 inline-flex min-h-12 items-center font-semibold text-[#F2B544] hover:text-[#FFD27A]">
            Open the full fee calculator →
          </Link>
        </div>

        <div className="min-w-0 rounded-3xl border border-[#2A313C] bg-[#11161D] p-5 sm:p-7">
          <p className="text-sm text-[#9BA7B4]">
            A {formatUsd(EXAMPLE_PRICE, { whole: true })} sports slab in your safe: net take-home by platform
          </p>
          <ul className="mt-5 space-y-3.5">
            {rec.options.map((o) => {
              const best = o.available && o.vaultCode === rec.best.vaultCode;
              if (!o.available) {
                return (
                  <li key={o.vaultCode}>
                    <div className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span className="text-[#9BA7B4]">{PLATFORM_FEES[o.vaultCode].exitLabel}</span>{" "}
                      <span className="text-right text-[13px] text-[#9BA7B4]">{o.unavailableReason ?? NOT_ACCEPTING_LABEL}</span>
                    </div>
                  </li>
                );
              }
              return (
                <li key={o.vaultCode}>
                  <div className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className={best ? "font-semibold text-[#FFD27A]" : "text-[#E6EDF3]"}>
                      {PLATFORM_FEES[o.vaultCode].exitLabel}
                      {best && " "}
                      {best && !PLATFORM_FEES[o.vaultCode].assumption && <span className="ml-1 rounded-full bg-[#F2B544] px-2 py-0.5 text-[11px] font-bold uppercase text-[#0A0D12]">Best</span>}
                      {best && PLATFORM_FEES[o.vaultCode].assumption && (
                        <span className="ml-1 inline-flex flex-wrap items-baseline gap-x-1.5 rounded-xl bg-[#F2B544] px-2 py-0.5 align-middle text-[#0A0D12]" data-best-badge>
                          <span className="text-[11px] font-bold uppercase">Best</span>{" "}
                          <span className="text-[11px] font-semibold normal-case">{FANATICS_BEST_LABEL}</span>
                        </span>
                      )}
                    </span>{" "}
                    <span className={`font-display tabular font-semibold ${best ? "text-[#FFD27A]" : "text-[#E6EDF3]"}`}>{formatUsd(o.netAfterTransfer)}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 rounded-full bg-[#161B22]" aria-hidden="true">
                    <div className={`h-2.5 rounded-full ${best ? "bg-[#F2B544]" : "bg-[#4A5563]"}`} style={{ width: `${(o.netAfterTransfer / max) * 100}%` }} />
                  </div>
                  {PLATFORM_FEES[o.vaultCode].estimateLabel && <p className="mt-1 text-[11px] text-[#9BA7B4]">{PLATFORM_FEES[o.vaultCode].estimateLabel}</p>}
                  {!best && PLATFORM_FEES[o.vaultCode].assumption && <p className="mt-1 text-[11px] text-[#9BA7B4]">{PLATFORM_FEES[o.vaultCode].exitLabel} {PLATFORM_FEES[o.vaultCode].assumption}.</p>}
                </li>
              );
            })}
          </ul>
          <details className="mt-6 rounded-xl border border-[#2A313C] bg-[#0D1117]">
            <summary className="flex min-h-12 cursor-pointer items-center justify-between px-4 text-sm font-semibold text-[#E6EDF3]">
              See the fee breakdown <ChevronDown className="vh-chev size-4 transition-transform" aria-hidden />
            </summary>
            <div className="overflow-x-auto px-4 pb-4">
              <table className="w-full min-w-[460px] text-left text-[13px]">
                <thead className="text-[11px] uppercase tracking-wider text-[#9BA7B4]">
                  <tr><th className="py-2 pr-2 font-medium">Platform</th><th className="py-2 pr-2 font-medium">Seller fee</th><th className="py-2 pr-2 font-medium">Ship / flat</th><th className="py-2 pr-2 font-medium">Move it there (estimate)</th><th className="py-2 text-right font-medium">Net</th></tr>
                </thead>
                <tbody className="divide-y divide-[#2A313C] text-[#AEB8C4]">
                  {rec.options.map((o) => (
                    o.available ? (
                    <tr key={o.vaultCode}>
                      <td className="py-2 pr-2 text-[#E6EDF3]">{PLATFORM_FEES[o.vaultCode].exitLabel}</td>
                      <td className="tabular py-2 pr-2">−{formatUsd(o.feeAmount)} ({(o.feePct * 100).toFixed(2).replace(/\.?0+$/, "")}%){PLATFORM_FEES[o.vaultCode].assumption && <>{" "}<span className="block text-[11px] text-[#9BA7B4]">{PLATFORM_FEES[o.vaultCode].assumption}</span></>}</td>
                      <td className="tabular py-2 pr-2">{o.flatDeductions ? `−${formatUsd(o.flatDeductions)}${o.vaultCode === "physical" ? " (estimate)" : ""}` : "$0"}</td>
                      <td className="tabular py-2 pr-2">{o.transferCost ? `−${formatUsd(o.transferCost)}${PLATFORM_FEES[o.vaultCode].moveInEstimated ? "*" : ""}` : "$0"}</td>
                      <td className="tabular py-2 text-right text-[#E6EDF3]">{formatUsd(o.netAfterTransfer)}</td>
                    </tr>
                    ) : (
                    <tr key={o.vaultCode}>
                      <td className="py-2 pr-2 text-[#E6EDF3]">{PLATFORM_FEES[o.vaultCode].exitLabel}</td>
                      <td className="py-2 text-right" colSpan={4}>{" "}{o.unavailableReason ?? NOT_ACCEPTING_LABEL}</td>
                    </tr>
                    )
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-[#9BA7B4]">* {MOVE_IN_ESTIMATE_LABEL}.</p>
              <ul className="mt-2 space-y-1 text-xs text-[#9BA7B4]">
                {PLATFORM_ORDER.filter((c) => PLATFORM_FEES[c].highValueThreshold != null || PLATFORM_FEES[c].sellerFeeBands).map((c) => (
                  <li key={c}>{PLATFORM_FEES[c].exitLabel}: {tierRuleText(c)}</li>
                ))}
                {PLATFORM_ORDER.filter((c) => PLATFORM_FEES[c].feeNote).map((c) => (
                  <li key={`${c}-note`}>{PLATFORM_FEES[c].exitLabel}: {PLATFORM_FEES[c].feeNote}</li>
                ))}
              </ul>
            </div>
          </details>
          <p className="mt-4 text-xs text-[#9BA7B4]">Fees change; verify with each platform. Fees last checked {fmtDate(FEES_LAST_CHECKED)}.</p>
          <EbayFeeSource className="mt-2 text-xs text-[#9BA7B4]" linkClassName="text-[#F2B544] underline underline-offset-2 hover:text-[#FFD27A]" />
        </div>
      </div>
    </section>
  );
}
