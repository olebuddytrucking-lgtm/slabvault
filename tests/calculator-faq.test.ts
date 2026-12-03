import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLATFORM_FEES } from "../config/fees";
import { DEFAULT_FEE_RULES } from "../lib/constants";
import { buildCalculatorFaqs, netByExit } from "../lib/calculator-faq";

const faqs = buildCalculatorFaqs(DEFAULT_FEE_RULES);
const answer = (q: RegExp) => faqs.find((f) => q.test(f.q))!.a;

describe("calculator FAQ matches the table", () => {
  it("config still holds the PSA $5 withdrawal and $12 move cost the hand math below assumes", () => {
    assert.equal(PLATFORM_FEES.psa_vault.withdrawalFee, 5);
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

  it("FAQ includes the PSA $5 withdrawal plus $12 move when starting in PSA Vault, and labels PSA as an estimate", () => {
    assert.match(answer(/PSA Vault seller fees/), /selling there nets \$940\.00 with nothing to move; sending it to eBay Vault instead nets \$903\.00 after the \$5\.00 PSA withdrawal and the \$12\.00 move/); // 920 - 5 - 12
    assert.match(answer(/PSA Vault seller fees/), /Estimate, verify with PSA/);
  });

  it("FAQ numbers follow the fee rules (cannot drift): change PSA withdrawal and they change", () => {
    const rules = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "psa_vault" ? { ...r, withdrawal_fee: 9 } : r));
    const a = buildCalculatorFaqs(rules)[0]!.a;
    assert.match(a, /sending it to eBay Vault instead nets \$899\.00 after the \$9\.00 PSA withdrawal/); // 920 - 9 - 12
  });
});
