import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { gradeText, HERO_SLABS } from "@/components/home/example-portfolio";

const ICON = `data:image/png;base64,${readFileSync(join(process.cwd(), "public/icon-192.png")).toString("base64")}`;

const OG_LAYOUT: [number, number, number][] = [[-7, 690, 110], [6, 930, 70], [-1, 820, 300]];

export const alt = "SlabVault: Every slab. Every vault. One number.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const slab = (label: string, grade: string, gradient: string, rotate: number, x: number, y: number) => (
  <div
    key={label}
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: 190,
      display: "flex",
      flexDirection: "column",
      padding: 10,
      borderRadius: 18,
      border: "2px solid rgba(255,255,255,0.18)",
      background: "rgba(255,255,255,0.07)",
      transform: `rotate(${rotate}deg)`,
    }}
  >
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#D9DEE5", borderRadius: 8, padding: "8px 10px", color: "#1A2027" }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>{label}</span>
      <span style={{ fontSize: 20, fontWeight: 800, marginLeft: 8, whiteSpace: "nowrap", flexShrink: 0 }}>{grade}</span>
    </div>
    <div style={{ marginTop: 10, height: 230, borderRadius: 8, background: gradient, display: "flex" }} />
  </div>
);

/** 1200×630 share image: drawn slabs + tagline. No real card art or logos. */
export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0A0D12", color: "#E6EDF3", position: "relative", fontFamily: "sans-serif" }}>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 80% 10%, rgba(242,181,68,0.22), transparent 55%)", display: "flex" }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 0 0 80px", width: 640 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 34, fontWeight: 700 }}>
            {/* Official Option C vault-door icon (file on disk, no rounded-square glyph). */}
            <img src={ICON} width={52} height={52} alt="" style={{ width: 52, height: 52 }} />
            SlabVault
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 36, fontSize: 70, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5 }}>
            <span>Every slab.</span>
            <span>Every vault.</span>
            <span style={{ color: "#F2B544" }}>One number.</span>
          </div>
          <div style={{ marginTop: 30, fontSize: 24, color: "#AEB8C4", display: "flex" }}>PSA Vault · Courtyard · eBay Vault · Fanatics Collect · your safe</div>
        </div>
        {HERO_SLABS.map((s, i) => {
          const [rot, x, y] = OG_LAYOUT[i]!;
          return slab(s.label.toUpperCase(), gradeText(s), s.gradient, rot, x, y);
        })}
      </div>
    ),
    size,
  );
}
