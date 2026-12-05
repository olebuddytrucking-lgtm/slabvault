import { ChevronDown } from "lucide-react";
import { FOUNDING_MEMBER_SEATS, PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/constants";
import { DEFAULT_FLIPPER_PRICE_LABEL, DEFAULT_PRO_PRICE_LABEL, foundingPriceLockSentence } from "@/lib/price-copy";
import { container, eyebrow, h2, section } from "@/components/home/ui";
import { VALUE_SOURCE_SENTENCE_SHARED } from "@/lib/value-source";
import { CONFIDENCE_BY_COLLECTORS, MAX_REPORTS_PER_DAY, MAX_SALE_AGE_DAYS, MAX_SALES_PER_COLLECTOR, REPORTS_TO_HIDE, MIN_ACCOUNT_AGE_DAYS, MIN_COLLECTORS_FOR_SHARED_VALUE, SMALL_POOL_COLLECTORS } from "@/config/pricing-pool";
import { WANT_LIST_DEFINITION, WATCHLIST_DEFINITION } from "@/config/features";

export function foundingMemberFaqAnswer(proLabel = DEFAULT_PRO_PRICE_LABEL, flipperLabel = DEFAULT_FLIPPER_PRICE_LABEL): string {
  return `${foundingPriceLockSentence(proLabel, flipperLabel)} The first ${FOUNDING_MEMBER_SEATS} paid members also get a direct line to the founder for feature requests. If a Founding Member cancels, their spot opens up for someone else.`;
}

/** "How do you value my slabs?" (grade-isolated pricing). Shared by the web and Play FAQ. */
export const VALUE_FAQ_ANSWER =
  `${VALUE_SOURCE_SENTENCE_SHARED} Only sales from the last ${MAX_SALE_AGE_DAYS} days count, and only for the exact same card, grade and grader, so a PSA 9 sale never changes a PSA 10 value. Each collector gets one vote: we take the middle price of each person's own recent sales (up to their last ${MAX_SALES_PER_COLLECTOR}), then the middle of those votes, so one person adding lots of sales can't move the value. A shared value only shows once at least ${MIN_COLLECTORS_FOR_SHARED_VALUE} different collectors have sales for that card and grade. Until then, you see a value from your own sales, marked "Based on your sales only", and everyone else sees "Not enough sales yet". When fewer than ${SMALL_POOL_COLLECTORS} collectors have sales, any vote more than double or less than half the others' is ignored. Sales from accounts less than ${MIN_ACCOUNT_AGE_DAYS} days old don't count toward shared values. Each value says "Based on N sales from M collectors", and its confidence label depends on how many different collectors there are: High (${CONFIDENCE_BY_COLLECTORS.high} or more), Medium (${CONFIDENCE_BY_COLLECTORS.medium} to ${CONFIDENCE_BY_COLLECTORS.high - 1}) or Low (${MIN_COLLECTORS_FOR_SHARED_VALUE} to ${CONFIDENCE_BY_COLLECTORS.medium - 1}). You can report a sale that looks wrong (up to ${MAX_REPORTS_PER_DAY} reports a day, never your own sale, and once per sale). If ${REPORTS_TO_HIDE} different established accounts (at least ${MIN_ACCOUNT_AGE_DAYS} days old, with a sale or slab added) report the same sale, it is hidden from every value until we review it. Reports from newer accounts are still read by us but never hide a sale, and unusual sales are flagged for review. Sales you add are shared anonymously: other people see the price and date, never who added it or your link.`;

export const FAQ_ITEMS = [
  { q: "Do I need PSA or eBay accounts?", a: "No. Add slabs by hand, by spreadsheet, or by scanning the barcode or QR on the slab label to fill in the cert number (Free: up to 25 slabs total; Collector Pro and Flipper: up to 500 slabs per import). PSA cert lookup and eBay comps are coming soon and will fill in details and prices automatically." },
  { q: "Do you hold my cards or log into my vaults?", a: "Never. You type in or upload what you own. SlabVault never asks for vault passwords and never touches your cards." },
  { q: "What's a want list and a Watchlist?", a: `${WANT_LIST_DEFINITION} ${WATCHLIST_DEFINITION}` },
  { q: "How do you value my slabs?", a: VALUE_FAQ_ANSWER },
  { q: "What does Founding Member mean?", a: foundingMemberFaqAnswer() },
  { q: "Does SlabVault earn money from links?", a: "Yes. Some deal links are paid links: if you buy through them, SlabVault may earn a commission. It never changes the price you pay, and SlabVault never sells, holds or ships cards." },
  { q: "Can I cancel?", a: "Yes, anytime from Settings → Manage billing in the app. You keep access until the end of the period you paid for. There are no refunds for partial periods, except where required by law." },
  { q: "Can I delete my account?", a: `Yes. Settings → Delete my account permanently deletes your login and all your SlabVault data, and cancels any subscription. You can also use the Delete your account page (getslabvault.com/delete-account) or email ${PRIVACY_EMAIL} from the account address with the subject "Delete my account".` },
  { q: "How do I reach you?", a: `Email ${SUPPORT_EMAIL} for help, billing or feedback, or ${PRIVACY_EMAIL} for privacy and data requests. We reply within two business days.` },
  { q: "Who is it for?", a: "Adult collectors (18+) of graded sports cards and Pokémon / TCG slabs. It's a tracking tool, not financial advice." },
];

const PLAY_FAQ_SKIP = new Set(["What does Founding Member mean?", "Does SlabVault earn money from links?", "Can I cancel?"]);

const PLAY_FAQ_ANSWERS: Record<string, string> = {
  "Do I need PSA or eBay accounts?": "No. Add slabs by hand, by cert number, by scanning the barcode or QR on the slab label, or with a spreadsheet. SlabVault never needs your PSA or eBay login and never holds your cards.",
  "Can I delete my account?": `Yes. Settings → Delete my account permanently deletes your login and all your SlabVault data. You can also use the Delete your account page (getslabvault.com/delete-account) or email ${PRIVACY_EMAIL} from the account address with the subject "Delete my account".`,
  "How do I reach you?": `Email ${SUPPORT_EMAIL} for help or feedback, or ${PRIVACY_EMAIL} for privacy and data requests. We reply within two business days.`,
};

/** Homepage FAQ rows. Play mode drops billing, plan-tier and affiliate-commission copy. */
export function faqItemsFor(
  twa: boolean,
  prices?: { pro: string; flipper: string },
): { q: string; a: string }[] {
  const items = prices
    ? FAQ_ITEMS.map((f) => (f.q === "What does Founding Member mean?" ? { ...f, a: foundingMemberFaqAnswer(prices.pro, prices.flipper) } : f))
    : FAQ_ITEMS;
  if (!twa) return items;
  return items.flatMap((f) => {
    if (PLAY_FAQ_SKIP.has(f.q)) return [];
    const a = PLAY_FAQ_ANSWERS[f.q];
    return [{ q: f.q, a: a ?? f.a }];
  });
}

export function Faq({ twa = false, prices }: { twa?: boolean; prices?: { pro: string; flipper: string } } = {}) {
  const items = faqItemsFor(twa, prices);
  return (
    <section id="faq" className={`${section} scroll-mt-20`}>
      <div className={`${container} max-w-[880px]`}>
        <p className={eyebrow}>FAQ</p>
        <h2 className={h2}>Questions</h2>
        <div className="mt-8 space-y-3">
          {items.map((f) => (
            <details key={f.q} className="rounded-2xl border border-[#2A313C] bg-[#11161D]">
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-5 py-3 text-left text-[16px] font-semibold text-[#E6EDF3]">
                {f.q}
                <ChevronDown className="vh-chev size-5 shrink-0 text-[#9BA7B4] transition-transform" aria-hidden />
              </summary>
              <p className="px-5 pb-5 text-[15px] leading-7 text-[#AEB8C4]">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
