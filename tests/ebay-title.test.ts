import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { subjectLastName, titleMatchesSpec } from "../lib/services/ebay-match";

const wemby = { grader: "PSA" as const, grade: 10, subject_name: "Victor Wembanyama", card_number: "136" };
const mahomes = { grader: "PSA" as const, grade: 10, subject_name: "Patrick Mahomes II", card_number: "269" };
const charizard = { grader: "PSA" as const, grade: 10, subject_name: "Charizard ex", card_number: "199" };

describe("subjectLastName", () => {
  it("uses the last significant token, not the first name", () => {
    assert.equal(subjectLastName("Victor Wembanyama"), "Wembanyama");
    assert.equal(subjectLastName("Shohei Ohtani"), "Ohtani");
  });

  it("skips generational suffixes like II / Jr", () => {
    assert.equal(subjectLastName("Patrick Mahomes II"), "Mahomes");
    assert.equal(subjectLastName("Ken Griffey Jr."), "Griffey");
  });

  it("handles single-token TCG names", () => {
    assert.equal(subjectLastName("Charizard"), "Charizard");
    assert.equal(subjectLastName("Charizard ex"), "Charizard");
  });
});

describe("titleMatchesSpec", () => {
  it("matches a listing that uses the player's last name (not only the first name)", () => {
    assert.equal(
      titleMatchesSpec("2023 Panini Prizm Wembanyama Silver #136 PSA 10", wemby),
      true,
    );
    assert.equal(
      titleMatchesSpec("2023 Panini Prizm Victor Wembanyama #136 PSA 10", wemby),
      true,
    );
  });

  it("does not match a title that only contains the first name", () => {
    assert.equal(
      titleMatchesSpec("2023 Panini Prizm Victor Silver #136 PSA 10", wemby),
      false,
    );
  });

  it("matches Patrick Mahomes II listings on 'Mahomes'", () => {
    assert.equal(
      titleMatchesSpec("2017 Panini Prizm Patrick Mahomes II #269 PSA 10", mahomes),
      true,
    );
    assert.equal(
      titleMatchesSpec("2017 Prizm Mahomes #269 PSA 10 Rookie", mahomes),
      true,
    );
  });

  it("matches a single-name TCG subject", () => {
    assert.equal(
      titleMatchesSpec("2023 Pokemon 151 Charizard ex SIR #199 PSA 10", charizard),
      true,
    );
  });

  it("rejects lots, reprints, and ungraded junk", () => {
    assert.equal(
      titleMatchesSpec("Wembanyama PSA 10 #136 lot of 3 silver prizms", wemby),
      false,
    );
    assert.equal(
      titleMatchesSpec("Wembanyama #136 PSA 10 reprint", wemby),
      false,
    );
  });

  it("requires the same grader and grade", () => {
    assert.equal(
      titleMatchesSpec("2023 Prizm Wembanyama #136 PSA 9", wemby),
      false,
    );
    assert.equal(
      titleMatchesSpec("2023 Prizm Wembanyama #136 BGS 10", wemby),
      false,
    );
  });
});
