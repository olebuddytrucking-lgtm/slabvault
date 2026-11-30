import { Inter, Space_Grotesk } from "next/font/google";

/** Homepage fonts, self-hosted by next/font (no runtime Google request). Same families as Grade Check. */
export const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", display: "swap", weight: ["500", "600", "700"] });
export const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
export const homeFontClass = `${display.variable} ${body.variable}`;
