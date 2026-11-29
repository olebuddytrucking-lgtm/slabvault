import { NextResponse, type NextRequest } from "next/server";
import { requestPasswordReset } from "@/lib/services/password-reset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    if (typeof body.email === "string") email = body.email;
  } catch {
    return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
  }
  const result = await requestPasswordReset(email, req.headers);
  const res = NextResponse.json({ message: result.message }, { status: result.status });
  if (result.retryAfterSec) res.headers.set("Retry-After", String(result.retryAfterSec));
  return res;
}
