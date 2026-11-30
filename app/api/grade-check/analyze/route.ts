import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/data";
import { StoreError } from "@/lib/data/store";
import { cleanGradedValues, ManualPriceSource } from "@/lib/prices/manual";
import { resolvePrices } from "@/lib/prices";
import { runGradeCheck, type CheckInput } from "@/lib/grading/run-check";
import { decodeImageDataUrl, demoDeps, sanitizePhoto, serverDeps } from "@/lib/services/grade-check";
import { clientIp, hitRateLimit } from "@/lib/services/auth-rate-limit";
import { errorMessage } from "@/lib/utils";
import type { GradedValues } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Edge = z.object({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() });
const Photo = z.object({ image: z.string().min(30).max(9_000_000), handles: z.object({ outer: Edge, inner: Edge }) });
const Money = z.coerce.number().min(0).max(10_000_000);
const Body = z.object({
  demo: z.boolean().optional(),
  front: Photo,
  back: Photo.nullable().optional(),
  card: z.object({
    name: z.string().max(120).default(""),
    year: z.coerce.number().int().min(1800).max(2100).nullable().optional(),
    setName: z.string().max(120).nullable().optional(),
    cardNumber: z.string().max(40).nullable().optional(),
  }),
  rawValue: Money.default(0),
  gradedValues: z.record(z.string(), Money).default({}),
  fee: Money.default(0),
  shipping: Money.default(0),
});

/**
 * POST /api/grade-check/analyze — the only place a Grade Check runs.
 * Quota is enforced here (server), before any upload or AI call.
 */
export async function POST(req: NextRequest) {
  let body: z.infer<typeof Body>;
  try {
    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ ok: false, code: "INVALID", message: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
    body = parsed.data;
  } catch {
    return NextResponse.json({ ok: false, code: "INVALID", message: "Invalid request" }, { status: 400 });
  }

  const ctx = await getSessionContext();
  const demo = Boolean(body.demo) || !ctx.authenticated;
  if (demo) {
    const rl = hitRateLimit(`gc-demo:${clientIp(req.headers)}`, 30);
    if (!rl.ok) return NextResponse.json({ ok: false, code: "RATE", message: "Too many demo checks. Try again in a few minutes." }, { status: 429 });
  }

  try {
    const [front, back] = await Promise.all([
      sanitizePhoto(decodeImageDataUrl(body.front.image)),
      body.back ? sanitizePhoto(decodeImageDataUrl(body.back.image)) : Promise.resolve(null),
    ]);
    let defaults: GradedValues = {};
    if (!demo && ctx.authenticated) defaults = (await ctx.store.getGradeSettings(ctx.userId).catch(() => null))?.graded_value_defaults ?? {};
    const card = { name: body.card.name, year: body.card.year ?? null, setName: body.card.setName ?? null, cardNumber: body.card.cardNumber ?? null };
    const prices = await resolvePrices(card.name ? { cardName: card.name, year: card.year, setName: card.setName, cardNumber: card.cardNumber } : { cardName: "" }, new ManualPriceSource({ rawValue: body.rawValue, gradedValues: body.gradedValues }, defaults));
    const input: CheckInput = {
      userId: ctx.authenticated ? ctx.userId : "demo",
      front: { bytes: front, handles: body.front.handles },
      back: back && body.back ? { bytes: back, handles: body.back.handles } : null,
      card,
      rawValue: prices.rawValue,
      gradedValues: prices.gradedValues,
      fee: body.fee,
      shipping: body.shipping,
    };
    const deps = demo || !ctx.authenticated ? demoDeps() : serverDeps(ctx.store, ctx.userId, ctx.email);
    const outcome = await runGradeCheck(input, deps);

    if (outcome.ok && !demo && ctx.authenticated) {
      // Remember this user's graded prices + fee/shipping as next time's defaults.
      await ctx.store
        .upsertGradeSettings({ user_id: ctx.userId, default_fee: body.fee, default_shipping: body.shipping, graded_value_defaults: cleanGradedValues({ ...defaults, ...body.gradedValues }) })
        .catch(() => undefined);
    }
    const status = outcome.ok ? 200 : outcome.code === "QUOTA" ? 402 : outcome.code === "WARMING_UP" ? 503 : 422;
    return NextResponse.json({ ...outcome, demo }, { status });
  } catch (err) {
    if (err instanceof StoreError && err.code === "QUOTA") return NextResponse.json({ ok: false, code: "QUOTA", message: err.message }, { status: 402 });
    if (err instanceof StoreError && err.code === "GC_SETUP") return NextResponse.json({ ok: false, code: "WARMING_UP", message: "Grade Check is warming up. Please try again a little later." }, { status: 503 });
    if (err instanceof StoreError) return NextResponse.json({ ok: false, code: "INVALID", message: err.message }, { status: 400 });
    console.error("[grade-check] analyze failed:", errorMessage(err));
    return NextResponse.json({ ok: false, code: "ERROR", message: "Something went wrong checking that card. Please try again." }, { status: 500 });
  }
}
