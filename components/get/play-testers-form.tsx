"use client";

import { useActionState } from "react";
import { joinPlayTestersWaitlist, type WaitlistState } from "@/app/actions/waitlist";
import { btnGold } from "@/components/home/ui";

const initial: WaitlistState = { status: "idle", message: "" };

export function PlayTestersForm() {
  const [state, action, pending] = useActionState(joinPlayTestersWaitlist, initial);
  if (state.status === "ok") {
    return (
      <p role="status" className="mt-4 rounded-xl border border-[#6FDD8B]/40 bg-[#6FDD8B]/10 px-4 py-3 text-[15px] text-[#C8F5D3]">
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} className="mt-4" noValidate>
      <label htmlFor="play-email" className="block text-sm font-medium text-[#E6EDF3]">
        Email
      </label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          id="play-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          className="min-h-12 w-full rounded-xl border border-[#2A313C] bg-[#0A0D12] px-4 text-[15px] text-[#E6EDF3] placeholder:text-[#9BA7B4] focus:border-[#F2B544] focus:outline-none sm:max-w-xs"
        />
        <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <button type="submit" disabled={pending} className={`${btnGold} disabled:opacity-60`}>
          {pending ? "Saving…" : "Join the testers list"}
        </button>
      </div>
      {state.status === "error" && (
        <p role="alert" className="mt-2 text-sm text-[#FF9C9C]">
          {state.message}
        </p>
      )}
    </form>
  );
}
