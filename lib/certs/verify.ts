// Pure: official cert-verification pages. These are links the user opens themselves; SlabVault
// never fetches or scrapes them. Checked 2026-12-02.
import type { Grader } from "@/types/database";

export interface VerifyLink {
  url: string;
  /** True when the URL already contains the cert number; otherwise the user copies it in. */
  deepLink: boolean;
  label: string;
}

const digits = (s: string) => s.replace(/\D/g, "");

export function verifyLink(grader: Grader, certNumber: string): VerifyLink {
  const n = digits(certNumber);
  switch (grader) {
    case "PSA":
      return { url: `https://www.psacard.com/cert/${n}`, deepLink: true, label: "Verify on PSA's site" };
    case "CGC":
      return { url: `https://www.cgccards.com/certlookup/${n}/`, deepLink: true, label: "Verify on CGC's site" };
    case "SGC":
      return { url: "https://www.gosgc.com/cert-code-lookup", deepLink: false, label: "Verify on SGC's site" };
    case "BGS":
    default:
      return { url: "https://www.beckett.com/grading/card-lookup", deepLink: false, label: "Verify on Beckett's site" };
  }
}
