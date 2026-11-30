"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { clientIp, hitRateLimit } from "@/lib/services/auth-rate-limit";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type WaitlistState = { status: "idle" | "ok" | "error"; message: string };

const Email = z.string().trim().toLowerCase().email().max(254);

/** Grade Check "Get notified": stores the email once in grade_check_waitlist (service role; IP is never stored). */
export async function joinGradeCheckWaitlist(_prev: WaitlistState, form: FormData): Promise<WaitlistState> {
  // Honeypot: real people never fill the hidden "company" field.
  if (String(form.get("company") ?? "").trim()) return { status: "ok", message: "Thanks! We'll email you once when Grade Check launches." };

  const parsed = Email.safeParse(form.get("email"));
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };

  const ip = clientIp(await headers());
  if (!hitRateLimit(`waitlist:ip:${ip}`, 5, Date.now(), 60 * 60 * 1000).ok) {
    return { status: "error", message: "Too many tries. Please wait a bit and try again." };
  }

  if (!isSupabaseConfigured()) return { status: "ok", message: "Thanks! (Demo mode: nothing was saved.)" };
  const { error } = await createSupabaseAdminClient()
    .from("grade_check_waitlist")
    .insert({ email: parsed.data, source: "home" });
  // Unique index is on lower(email); a duplicate insert just reports success.
  if (error && !/duplicate key/i.test(error.message)) {
    console.error("[waitlist] insert failed:", error.message);
    return { status: "error", message: "Couldn't save that right now. Please try again." };
  }
  return { status: "ok", message: "You're on the list. We'll email you once when Grade Check launches." };
}
