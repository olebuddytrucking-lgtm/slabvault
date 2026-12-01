import { NextResponse, type NextRequest } from "next/server";
import { VAULT_LABELS } from "@/lib/constants";
import { getSessionContext } from "@/lib/data";
import { basisFromSource, formatReportDate, sanitizeOwnerName, type ReportItem } from "@/lib/insurance-format";
import { renderInsuranceReport } from "@/lib/services/insurance-report";
import { buildDashboardData } from "@/lib/services/portfolio";
import { insuranceReportMessage, limitsFor, type LimitAudience } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET /api/reports/insurance?owner=Name&tz=America/Phoenix — PDF of the signed-in user's collection (Pro & Flipper). */
export async function GET(req: NextRequest) {
  try {
    const ctx = await getSessionContext();
    if (!ctx.authenticated) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    const { store, userId, email } = ctx;
    const profile = await store.getProfile(userId, email);
    if (!limitsFor(profile.tier).insuranceReport) {
      const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
      return NextResponse.json({ error: insuranceReportMessage(audience) }, { status: 403 });
    }

    const data = await buildDashboardData(store, userId, email);
    const items: ReportItem[] = [...data.slabs]
      .sort((a, b) => VAULT_LABELS[a.vault_location].localeCompare(VAULT_LABELS[b.vault_location]) || b.valuation.grossValue - a.valuation.grossValue)
      .map((s) => ({
        // The grade has its own column, so drop the trailing "PSA 10" from the card title.
        title: s.title.replace(new RegExp(`\\s+${s.grader}\\s+\\S+$`), ""),
        grader: s.grader,
        grade: Number(s.spec.grade),
        cert: s.cert_number.startsWith("MANUAL-") ? "(none)" : s.cert_number,
        location: VAULT_LABELS[s.vault_location],
        value: s.valuation.grossValue,
        cost: Number(s.cost_basis),
        basis: basisFromSource(s.valuation.valueSource),
      }));

    const params = req.nextUrl.searchParams;
    const date = formatReportDate(new Date(), params.get("tz"));
    const pdf = await renderInsuranceReport({
      ownerName: sanitizeOwnerName(params.get("owner"), email ?? ""),
      preparedOn: date.long,
      items,
    });

    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="slabvault-insurance-report-${date.iso}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[report] insurance PDF failed:", errorMessage(err));
    return NextResponse.json({ error: "Couldn't build the report right now. Please try again." }, { status: 500 });
  }
}
