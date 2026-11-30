import { ImageResponse } from "next/og";

export const alt = "SlabVault: Every slab. Every vault. One number.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const slab = (label: string, grade: string, gradient: string, rotate: number, x: number, y: number) => (
  <div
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
      <span style={{ fontSize: 24, fontWeight: 800 }}>{grade}</span>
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
            <div style={{ width: 46, height: 46, borderRadius: 12, border: "3px solid #F2B544", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <div style={{ width: 22, height: 22, borderRadius: 11, border: "3px solid #F2B544", display: "flex" }} />
            </div>
            SlabVault
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 36, fontSize: 70, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5 }}>
            <span>Every slab.</span>
            <span>Every vault.</span>
            <span style={{ color: "#F2B544" }}>One number.</span>
          </div>
          <div style={{ marginTop: 30, fontSize: 24, color: "#AEB8C4", display: "flex" }}>PSA Vault · Courtyard · eBay Vault · Fanatics Collect · your safe</div>
        </div>
        {slab("FIRE DRAGON HOLO", "10", "linear-gradient(135deg,#ff8a4c,#c2185b 50%,#3b1f6b)", -7, 690, 110)}
        {slab("ROOKIE PHENOM", "9.5", "linear-gradient(140deg,#4fd1c5,#2b6cb0 55%,#1a202c)", 6, 930, 70)}
        {slab("TWO-WAY STAR RC", "9", "linear-gradient(130deg,#f6e05e,#ed8936 45%,#2d3748)", -1, 820, 300)}
      </div>
    ),
    size,
  );
}
