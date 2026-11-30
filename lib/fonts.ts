import { Inter, Space_Grotesk } from "next/font/google";

/** Grade Check fonts (self-hosted by next/font, so no runtime Google request). */
export const gcDisplay = Space_Grotesk({ subsets: ["latin"], variable: "--font-gc-display", display: "swap", weight: ["500", "600", "700"] });
export const gcBody = Inter({ subsets: ["latin"], variable: "--font-gc-body", display: "swap" });

export const gcFontClass = `${gcDisplay.variable} ${gcBody.variable}`;
