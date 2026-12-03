import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLATFORM_FEES, withdrawalQuote } from "../config/fees";
import { DEFAULT_FEE_RULES } from "../lib/constants";
import { buildCalculatorFaqs, netByExit } from "../lib/calculator-faq";

const faqs = buildCalculatorFaqs(DEFAULT_FEE_RULES);
const answer = (q: RegExp) => faqs.find((f) => q.test(f.q))!.a;

describe("calculator FAQ matches the table", () => {
  it("config holds PSA's withdrawal table ($24.99 + $4.99 for a $1,000 slab) and the $12 move cost the hand math below assumes", () => {
    assert.equal(withdrawalQuote("psa_vault", 1000)!.total, 29.98);
    assert.equal(PLATFORM_FEES.psa_vault.moveInCost, 12);
  });

  it("table (from safe, $1,000) equals the hand-computed values", () => {
    const t = netByExit(DEFAULT_FEE_RULES, "physical");
    assert.equal(t.psa_vault.netAfterTransfer, 1000 - 1000 * 0.06 - 12); // 928 (PSA figures unchanged, labeled estimate)
    assert.equal(t.ebay_vault.netAfterTransfer, 1000 - 1000 * 0.08 - 12); // 908
    assert.equal(t.fanatics.netAfterTransfer, 1000 - 1000 * 0.06 - 12); // 928 (6% Buy Now)
    assert.equal(t.courtyard.netAfterTransfer, 1000 - 1000 * 0 - 12); // 988 on paper, but...
    assert.equal(t.courtyard.available, false); // ...Courtyard is not accepting new cards, so it is not ranked
    assert.equal(t.physical.netAfterTransfer, 1000 - 1000 * 0.1325 - 15); // 852.5
  });

  it("FAQ shows the same after-move numbers as the table", () => {
    assert.match(answer(/PSA Vault seller fees/), /about \$928\.00 through PSA Vault vs \$908\.00 through eBay Vault/);
    assert.match(answer(/Courtyard/), /Courtyard charges 0%/);
    assert.match(answer(/Courtyard/), /not accepting new cards/);
    assert.match(answer(/Courtyard/), /already at Courtyard, a \$1,000 sale nets about \$1,000\.00 with nothing to move/);
    assert.doesNotMatch(answer(/Courtyard/), /\$988/); // never advertises the unranked move-in number
    assert.match(answer(/from my safe/), /about \$852\.50 net on \$1,000/);
  });

  it("FAQ uses PSA's withdrawal table ($29.98 for a $1,000 slab, $24.99 after 90 days) plus the $12 move when starting in PSA Vault, and labels PSA as an estimate", () => {
    const a = answer(/PSA Vault seller fees/);
    assert.match(a, /selling there nets \$940\.00 with nothing to move; sending it to eBay Vault instead nets \$878\.02 after the \$29\.98 PSA withdrawal \(\$24\.99 PSA insured shipping plus \$4\.99 if it was vaulted under 90 days ago; \$24\.99 after that\) and the \$12\.00 move/); // 920 - 29.98 - 12
    assert.doesNotMatch(a, /\$5\.00 PSA withdrawal/);
    assert.match(a, /Estimate, verify with PSA/);
    assert.doesNotMatch(answer(/PSA Vault seller fees/), /to withdraw/); // no stale flat "$5 to withdraw" in the fee summary
    assert.match(answer(/from my safe/), /\$29\.98 to take it out of PSA Vault/);
  });

  it("a stale database withdrawal_fee for PSA can't change the FAQ (the table is the source)", () => {
    const rules = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "psa_vault" ? { ...r, withdrawal_fee: 5 } : r));
    const a = buildCalculatorFaqs(rules)[0]!.a;
    assert.match(a, /nets \$878\.02 after the \$29\.98 PSA withdrawal/);
    assert.doesNotMatch(a, /\$5 to withdraw|\$5\.00 to withdraw/);
  });
});
