"use client";
import { useState } from "react";
import Link from "next/link";
import { Award, Check, Loader2 } from "lucide-react";
import { restorePurchase } from "@/app/actions/account";
import { GcButton, GcCard, GcLink } from "@/components/grade-check/ui";
import { cn } from "@/lib/utils";
import type { Tier } from "@/types/database";

interface Plan {
  amount: string;
  interval: string;
}

const PRO = ["Unlimited Grade Checks", "Batch mode: up to 20 cards at a time", "Full vault tracking with net value", "Price alerts on owned cards (coming soon)"];
const FLIPPER = ["Everything in Pro", "Live price spreads across vaults (coming soon)", "Buy / sell alerts (coming soon)"];

export function Paywall({ pro, flipper, tier, signedIn, founding }: { pro: Plan; flipper: Plan; tier: Tier; signedIn: boolean; founding: { seatsLeft: number | null } | null }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checkout = (plan: "pro" | "flipper", f = false) => (signedIn ? `/checkout?plan=${plan}${f ? "&founding=1" : ""}` : `/login?plan=${plan}`);

  return (
    <div className="space-y-5">
      <header className="space-y-2 pt-2 text-center">
        <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">Stop paying to grade the wrong cards</h1>
        <p className="text-gc-muted">One bad submission costs more than a month of Pro.</p>
      </header>

      {founding && (founding.seatsLeft == null || founding.seatsLeft > 0) && (
        <GcCard className="flex items-start gap-3 border-gc-gold/50 bg-gc-gold/10">
          <Award className="mt-0.5 size-6 shrink-0 text-gc-gold" aria-hidden />
          <div className="flex-1">
            <p className="font-semibold text-gc-gold">Founding Member pricing</p>
            <p className="text-sm text-gc-text">The first 25 members lock in a lifetime price.{founding.seatsLeft != null && ` ${founding.seatsLeft} spots left.`}</p>
            <GcLink href={checkout("pro", true)} className="mt-3">Claim a Founding spot</GcLink>
          </div>
        </GcCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <GcCard className={cn("relative space-y-4 border-2 border-gc-gold")}>
          <span className="absolute -top-3 left-4 rounded-full bg-gc-gold px-3 py-0.5 text-xs font-bold text-gc-bg">Most popular</span>
          <div>
            <h2 className="text-xl font-semibold">Pro</h2>
            <p className="font-display text-3xl font-bold">{pro.amount}<span className="text-base font-medium text-gc-muted">/{pro.interval === "month" ? "mo" : pro.interval}</span></p>
          </div>
          <ul className="space-y-2 text-sm">{PRO.map((f) => <li key={f} className="flex gap-2"><Check className="size-5 shrink-0 text-gc-green" aria-hidden />{f}</li>)}</ul>
          {tier === "pro" ? <p className="text-center font-semibold text-gc-green">You&apos;re on Pro</p> : <GcLink href={checkout("pro")} className="w-full">Start Pro</GcLink>}
        </GcCard>
        <GcCard className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Flipper</h2>
            <p className="font-display text-3xl font-bold">{flipper.amount}<span className="text-base font-medium text-gc-muted">/{flipper.interval === "month" ? "mo" : flipper.interval}</span></p>
          </div>
          <ul className="space-y-2 text-sm">{FLIPPER.map((f) => <li key={f} className="flex gap-2"><Check className="size-5 shrink-0 text-gc-green" aria-hidden />{f}</li>)}</ul>
          {tier === "flipper" ? <p className="text-center font-semibold text-gc-green">You&apos;re on Flipper</p> : <GcLink variant="secondary" href={checkout("flipper")} className="w-full">Start Flipper</GcLink>}
        </GcCard>
      </div>

      <div className="space-y-2 text-center text-sm text-gc-muted">
        <p>Secure checkout by Stripe. Cancel anytime.</p>
        {signedIn && (
          <GcButton
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await restorePurchase();
              setBusy(false);
              setMsg(r.ok ? `Restored: you're on ${r.data.tier === "pro" ? "Pro" : "Flipper"}.` : r.error);
            }}
          >
            {busy && <Loader2 className="animate-spin" />}Restore purchase
          </GcButton>
        )}
        {msg && <p role="status" className="text-gc-gold">{msg}</p>}
        <p>
          <Link href="/terms" className="inline-flex min-h-12 items-center px-2 underline">Terms</Link> ·{" "}
          <Link href="/privacy" className="inline-flex min-h-12 items-center px-2 underline">Privacy</Link>
        </p>
      </div>
    </div>
  );
}
