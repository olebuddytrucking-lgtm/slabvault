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
    assert.equal(t.psa_vault.netAfterTransfer, 1000 - 1000 * 0.06 - 12); // 928
    assert.equal(t.ebay_vault.netAfterTransfer, 1000 - 1000 * 0.08 - 12); // 908
    assert.equal(t.courtyard.netAfterTransfer, 1000 - 1000 * 0.05 - 12); // 938
    assert.equal(t.physical.netAfterTransfer, 1000 - 1000 * 0.1325 - 15); // 852.5
  });

  it("FAQ shows the same after-move numbers as the table", () => {
    assert.match(answer(/PSA Vault seller fees/), /about \$928\.00 through PSA Vault vs \$908\.00 through eBay Vault/);
    assert.match(answer(/Courtyard/), /nets about \$938\.00 after the estimated \$12\.00/);
    assert.match(answer(/from my safe/), /about \$852\.50 net on \$1,000/);
  });

  it("FAQ includes the PSA $5 withdrawal plus $12 move when starting in PSA Vault", () => {
    assert.match(answer(/PSA Vault seller fees/), /selling there nets \$940\.00 with nothing to move; sending it to eBay Vault instead nets \$903\.00 after the \$5\.00 PSA withdrawal and the \$12\.00 move/); // 920 - 5 - 12
    assert.match(answer(/Courtyard/), /From PSA Vault it nets \$933\.00, because the \$5\.00 PSA withdrawal is added to the \$12\.00 move/); // 950 - 5 - 12
  });

  it("FAQ numbers follow the fee rules (cannot drift): change PSA withdrawal and they change", () => {
    const rules = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "psa_vault" ? { ...r, withdrawal_fee: 9 } : r));
    const a = buildCalculatorFaqs(rules)[1]!.a;
    assert.match(a, /From PSA Vault it nets \$929\.00, because the \$9\.00 PSA withdrawal/); // 950 - 9 - 12
  });
});
