import { ImageResponse } from "next/og";
import { loadPublicCheck } from "@/lib/services/public-check";
import { rangeLabelOf } from "@/lib/grading/combine";
import { VERDICT_LABEL } from "@/lib/grading/money";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "SlabVault Grade Check result";

const COLORS = { grade_it: "#6FDD8B", sell_raw: "#58A6FF", keep: "#F2B544" } as const;

/** Clean share card: SlabVault logo, card name, verdict, grade range. */
export default async function OgImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await loadPublicCheck(id);
  const name = r?.check.card_name ?? "Grade Check";
  const verdict = r?.check.verdict ?? null;
  const range = r ? rangeLabelOf(r.check.grade_distribution) : "";
  const color = verdict ? COLORS[verdict] : "#F2B544";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0D1117", color: "#E6EDF3", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: "#F2B544", color: "#0D1117", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 38, fontWeight: 800 }}>S</div>
          <div style={{ fontSize: 40, fontWeight: 700 }}>SlabVault</div>
          <div style={{ fontSize: 28, color: "#9BA7B4", marginLeft: 12 }}>Grade Check</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 44, color: "#9BA7B4" }}>{name.slice(0, 60)}</div>
          <div style={{ fontSize: 120, fontWeight: 800, color }}>{verdict ? VERDICT_LABEL[verdict] : "Checked"}</div>
          <div style={{ fontSize: 48, fontWeight: 700 }}>{range}</div>
        </div>
        <div style={{ fontSize: 22, color: "#9BA7B4" }}>Estimate from photos, not a grading promise. Not affiliated with PSA.</div>
      </div>
    ),
    size,
  );
}
