import { NextResponse, type NextRequest } from "next/server";
import { getSessionContext } from "@/lib/data";
import { isLegacyModeEnabled } from "@/lib/env";
import { BASIS_CODE, basisFromSource, formatReportDate, sanitizeOwnerName } from "@/lib/insurance-format";
import { legacyAccessMode } from "@/lib/legacy/access";
import { buildHeirGuide } from "@/lib/legacy/guide";
import { snapshotGate } from "@/lib/legacy/service";
import { buildSnapshot, snapshotRateLimited } from "@/lib/legacy/snapshot";
import { renderLegacySnapshot } from "@/lib/legacy/snapshot-pdf";
import { getLegacyStore } from "@/lib/legacy/store";
import { buildDashboardData } from "@/lib/services/portfolio";
import { isTwaFromCookies, isTwaStoreParam } from "@/lib/twa";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * GET /api/legacy/snapshot?tz=America/Phoenix&private=1 — the signed-in owner's Legacy
 * snapshot PDF. Switch on, website only (never Play), paid plans only, 10 per hour.
 * Reads only; writes nothing.
 */
export async function GET(req: NextRequest) {
  try {
    if (!isLegacyModeEnabled()) return new NextResponse("Not found", { status: 404 });
    const params = req.nextUrl.searchParams;
    if (isTwaStoreParam(params.get("store")) || (await isTwaFromCookies())) return NextResponse.json({ error: "Not available." }, { status: 404 });
    const ctx = await getSessionContext();
    if (!ctx.authenticated) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    const { store, userId, email } = ctx;
    const [data, legacy] = await Promise.all([buildDashboardData(store, userId, email), getLegacyStore()]);
    const rows = await legacy.load(userId);
    const gate = snapshotGate(data.profile.tier, rows.entries.length);
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
    if (snapshotRateLimited(userId)) return NextResponse.json({ error: "That's a lot of snapshots in one hour. Please try again a little later." }, { status: 429 });

    const mode = legacyAccessMode(data.profile.tier, rows.entries.length);
    const guide = buildHeirGuide({ slabs: data.slabs, heirs: rows.heirs, entries: rows.entries, settings: rows.settings, mode, audience: "owner", feeRules: data.feeRules });
    const basisCode = Object.fromEntries(data.slabs.map((s) => [s.id, BASIS_CODE[basisFromSource(s.valuation.valueSource)]]));
    const date = formatReportDate(new Date(), params.get("tz"));
    const snapshot = buildSnapshot({
      guide,
      ownerName: sanitizeOwnerName(rows.settings?.display_name ?? params.get("owner"), "Collection owner"),
      dateLabel: date.long,
      includePrivate: params.get("private") !== "0",
      basisCode,
    });
    const pdf = await renderLegacySnapshot(snapshot);
    console.info(`[legacy] snapshot.generated rows=${snapshot.rows.length}`);
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="slabvault-legacy-snapshot-${date.iso}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (err) {
    console.error("[legacy] snapshot PDF failed:", errorMessage(err));
    return NextResponse.json({ error: "Couldn't build the snapshot right now. Please try again." }, { status: 500 });
  }
}
