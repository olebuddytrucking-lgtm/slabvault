import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/services/password-reset-shared";

const OTP_TYPES = new Set<EmailOtpType>(["recovery", "magiclink", "signup", "invite", "email_change", "email"]);

/** Magic-link / recovery return URL: exchanges the code or token hash for a session cookie. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const tokenHash = url.searchParams.get("token_hash");
  const typeParam = url.searchParams.get("type");
  const code = url.searchParams.get("code");
  const supabase = await createSupabaseServerClient();

  if (tokenHash) {
    const type = (OTP_TYPES.has(typeParam as EmailOtpType) ? typeParam : "recovery") as EmailOtpType;
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) {
      const dest = type === "recovery" || next === "/reset-password" ? "/reset-password" : "/login";
      return NextResponse.redirect(new URL(`${dest}?error=${encodeURIComponent("This reset link is invalid or has expired.")}`, req.url));
    }
    return NextResponse.redirect(new URL(next === "/" && type === "recovery" ? "/reset-password" : next, req.url));
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error.message)}`, req.url));
  }
  return NextResponse.redirect(new URL(next, req.url));
}
