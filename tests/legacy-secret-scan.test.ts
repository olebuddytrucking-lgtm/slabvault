import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { maskSecrets, MASKED_TEXT, scanFields, scanForSecrets } from "../lib/legacy/secret-scan";

// Must be BLOCKED (passwords, PINs, combos, 2FA/recovery, seeds, cards, SSNs).
const POSITIVE = [
  "password: hunter2",
  "Password: sunshine",
  "password = Tr0ub4dor",
  "my password is hunter2",
  "Password is sunshine",
  "PSA login password: Collect0r!",
  "pw: dad1999",
  "pwd=Blue$ky22",
  "passcode: 482913",
  "passcode is 4829",
  "PIN 4821",
  "pin: 0000",
  "PIN = 7734",
  "the pin is 2468",
  "ATM pin 9911",
  "safe 12-34-56",
  "Safe combo 12-34-56",
  "combo: 10-20-30",
  "combination 36 24 12",
  "Combination is 4-17-33",
  "Dial R 12 L 34 R 56 to open",
  "right 10 left 20 right 30",
  "Turn the dial 40 20 10 on the gun safe",
  "lock 12/24/36",
  "safe code 5521",
  "Safe: 7788",
  "lockbox 1234",
  "keypad 246810",
  "code: 1234",
  "unlock code 8899",
  "the code is 4321",
  "2FA: 492013",
  "2fa backup 92KD-1LQ0-ZZ8P",
  "otp 552019",
  "authenticator code 123456",
  "Recovery codes: 8f2k-1n3d-0pq9-77xa",
  "backup codes abcd1-efgh2-ijkl3",
  "a1b2c3d4 e5f6a7b8 recovery",
  "codes 12ab3 45cd6 78ef9 10gh1 23ij4 56kl7 89mn0 11op2",
  "seed phrase: abandon ability able about above absent absorb abstract absurd abuse access accident",
  "abandon ability able about above absent absorb abstract absurd abuse access accident",
  "zoo wreck tiger flame quote river spice candy orbit lunar hazard magnet",
  "recovery phrase cabin olive tribe orbit lunar spice candy magnet",
  "Xk9#mP2$qL7&vR4!",
  "aB3$dE6^gH9*jK2",
  "ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4",
  "https://dad:secretpass@example.com/vault",
  "card 4111 1111 1111 1111",
  "4111111111111111",
  "5500-0000-0000-0004",
  "SSN 123-45-6789",
  "his social is 078-05-1120",
  "security answer: Fluffy99",
  "login: Dad1999!",
  "PSA account password Slabs2024",
  "courtyard pw is Rookie23",
  "pass phrase: Blue Horse 77",
  "passkey 99ab12",
  "mfa code 334455",
  "Gun safe combination is 25-50-75",
  "Combo 5 10 15",
  "padlock 4-4-4",
  "Safe opens with 31 15 47",
];

// Must PASS (normal notes, locations, prices, certs, years, emails).
const NEGATIVE = [
  "Dad pulled this with me in 1999",
  "Bought for $450 in 2019",
  "PSA cert 12345678",
  "Safe is in the hall closet, key in my desk",
  "Account email: dad@example.com",
  "Grandma loved Pokémon",
  "second shelf, blue folder",
  "Top shelf of the gun safe, left side",
  "In the blue binder under the bed",
  "The password is in the blue folder in the home safe",
  "Passwords are in my password manager; ask Mom",
  "The combination is with Uncle Joe",
  "Combination: ask your mother",
  "PIN is in the envelope taped inside the desk",
  "2FA is on my phone",
  "Recovery codes are in the safe deposit box at the bank",
  "Login email is dad@example.com",
  "Courtyard login is dad@example.com",
  "PSA cert code 87654321",
  "Cert 45678901, graded 2021",
  "Pulled at the 2003 National in Chicago",
  "Michael Jordan 1986 Fleer #57",
  "1999 Pokemon Base Set Charizard Holo #4",
  "Worth about $1,200 as of 2026",
  "Sell this one at Courtyard, not to a local shop",
  "Keep this for Maria, she loves Kobe",
  "Give to Jake when he turns 18",
  "Our first card show together, summer of 2005",
  "Bought from a dealer at the 2015 Phoenix show for $300",
  "This was Grandpa's favorite card",
  "Call Mike at the card shop if you need help: 480-555-0134",
  "Attorney: Jane Smith, 602-555-0199",
  "jane.smith@lawfirm.com",
  "Estate attorney is at Smith & Jones in Mesa",
  "Look up the cert on psacard.com before selling",
  "Don't sell the whole collection as one lot",
  "Get 2-3 offers before selling",
  "PSA 10, BGS 9.5 and SGC 9 are in the green box",
  "Graded PSA 9 in 2018, resubmitted in 2020",
  "It's in the PSA Vault under my account",
  "In the closet safe, bottom shelf",
  "Safe deposit box at Chase on Main Street",
  "The safe key is with Aunt Carol",
  "Topps Chrome 2018 Shohei Ohtani RC #150",
  "Zip code 85142",
  "Tracking code 1Z999 is old, ignore",
  "Set code SV01 English",
  "Promo code was for a discount",
  "Pinball themed card from 1992",
  "Pinnacle 1997 Derek Jeter",
  "Opening day 2009 with Dad",
  "Login with Google, the email is on file",
  "my dad and i went to every card show we could find each summer",
  "Lincoln Mint 1979 is the oldest one",
  "We paid $85 each for these two in 2012",
  "Kept in a top loader inside a team bag",
  "Vault: PSA, account under my name",
  "Keep. Do not sell this one, ever.",
  "Sell. It should go for around $900.",
  "Front left corner has a tiny ding",
  "Phone number for the shop is (480) 555-0100",
  "Card number 23 of the set",
  "Code of conduct for the show",
  "He pulled it from pack 12 of the box",
  "2nd shelf, behind the photo albums",
  "Ask Maria; she knows where the key is",
  "Slab 3 of 10 in the Kobe set",
];

describe("Legacy secret scan", () => {
  it("has a big enough corpus (≥ 60 positive, ≥ 60 negative)", () => {
    assert.ok(POSITIVE.length >= 60, `positives: ${POSITIVE.length}`);
    assert.ok(NEGATIVE.length >= 60, `negatives: ${NEGATIVE.length}`);
  });
  for (const s of POSITIVE) {
    it(`blocks: ${s.slice(0, 50)}`, () => assert.equal(scanForSecrets(s).blocked, true, `expected block for "${s}"`));
  }
  for (const s of NEGATIVE) {
    it(`allows: ${s.slice(0, 50)}`, () => {
      const r = scanForSecrets(s);
      assert.equal(r.blocked, false, `false positive (${r.rule}) for "${s}"`);
    });
  }
  it("empty values pass", () => {
    assert.equal(scanForSecrets("").blocked, false);
    assert.equal(scanForSecrets(null).blocked, false);
    assert.equal(scanForSecrets("   ").blocked, false);
  });
  it("scanFields reports the field and only the rule id", () => {
    const r = scanFields({ personal_note: "Dad's card", safe_location: "safe 12-34-56" });
    assert.deepEqual(r, { field: "safe_location", rule: "dial_combo" });
    assert.equal(scanFields({ a: "fine", b: "also fine" }), null);
  });
  it("masks at render time", () => {
    assert.equal(maskSecrets("PIN 4821"), MASKED_TEXT);
    assert.equal(maskSecrets("blue folder"), "blue folder");
    assert.equal(maskSecrets(null), null);
  });
  it("fuzz: random prose never throws and short numbers alone pass", () => {
    const words = ["dad", "card", "show", "PSA", "10", "1999", "safe", "shelf", "blue", "folder", "$450", "Maria", "keep", "sell"];
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 2000; i++) {
      const n = 1 + Math.floor(rnd() * 12);
      const s = Array.from({ length: n }, () => words[Math.floor(rnd() * words.length)]).join(" ");
      scanForSecrets(s);
    }
    assert.equal(scanForSecrets("10").blocked, false);
    assert.equal(scanForSecrets("PSA 10").blocked, false);
  });
});
