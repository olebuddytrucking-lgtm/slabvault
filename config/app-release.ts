/**
 * Sideload Android release metadata for the /get page.
 * Size, SHA-256 and the signing-certificate fingerprint are computed from
 * public/downloads/slabvault.apk (version 1.0.0, built 2026-11-30).
 */
export const APP_RELEASE = {
  version: "1.0.0",
  versionCode: 1,
  fileName: "slabvault.apk",
  href: "/downloads/slabvault.apk",
  fileSizeBytes: 158260,
  fileSizeLabel: "155 KB",
  releasedOn: "2026-11-30",
  releasedOnLabel: "November 30, 2026",
  sha256: "39ced08bd4b8d076a5734c6ec20c230e86ea674c7370ef7a14c346cedc4d18bf",
  signingCertSha256: "d513448ff91ac1939e1a36f71407006f408d6533342661e12b434dce5c7365dc",
  changelog: [
    "First Android app you can install from getslabvault.com.",
    "Opens the same SlabVault site you already use, full screen, with no browser bar.",
    "Adds a home-screen install (PWA) for Chrome and Samsung Internet.",
  ],
} as const;

export function formatSha256(hex: string): string {
  return hex.replace(/[^0-9a-f]/gi, "").toUpperCase().replace(/(.{2})(?=.)/g, "$1:");
}
