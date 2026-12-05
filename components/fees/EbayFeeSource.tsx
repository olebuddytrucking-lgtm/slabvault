import { EBAY_SELL_FEES_CHECKED, EBAY_SELLER_CENTER_FEES_URL, EBAY_SELLING_FEES_URL, PLATFORM_FEES } from "@/config/fees";

const fmtChecked = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * Where the eBay (ship it yourself) fee comes from: the two official eBay fee pages and the date we last read them.
 * Rendered as text + links so it shows on the page (the URLs used to live only in config/fees.ts).
 */
export function EbayFeeSource({ linkClassName, className }: { linkClassName?: string; className?: string }) {
  const pct = `${(PLATFORM_FEES.physical.sellerFeePct * 100).toFixed(2).replace(/\.?0+$/, "")}%`;
  const link = linkClassName ?? "underline underline-offset-2";
  return (
    <p className={className} data-ebay-fee-source>
      {PLATFORM_FEES.physical.exitLabel} fee source: eBay&apos;s official fee pages,{" "}
      <a className={link} href={EBAY_SELLING_FEES_URL} target="_blank" rel="noopener noreferrer">eBay selling fees</a>
      {" "}and{" "}
      <a className={link} href={EBAY_SELLER_CENTER_FEES_URL} target="_blank" rel="noopener noreferrer">eBay Seller Center seller fees</a>
      . Trading cards: {pct} of the total sale up to $7,500 per item, plus eBay&apos;s per-order fee (not modeled here). Shipping is our own estimate; eBay does not publish one. Last checked {fmtChecked(EBAY_SELL_FEES_CHECKED)}.
    </p>
  );
}
