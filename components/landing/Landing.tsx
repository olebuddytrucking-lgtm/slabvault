import Link from "next/link";
import { Award, BellRing, FileSpreadsheet, FileText, LineChart, Lock, PencilLine, Scale, ShieldCheck, Sparkles, Vault } from "lucide-react";
import { FOUNDING_MEMBER_SEATS, PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/constants";
import type { PublicPricing } from "@/lib/pricing";
import { COMING_SOON_FEATURES, PLAN_FEATURES, SOON_LABEL } from "@/lib/plan-features";
import { PlanFeatureList } from "@/components/ui/plan-features";

const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400";
const primary = `${btn} bg-emerald-500 text-slate-950 hover:bg-emerald-400`;
const amber = `${btn} bg-amber-400 text-slate-950 hover:bg-amber-300`;
const ghost = `${btn} border border-slate-700 text-slate-100 hover:border-slate-500`;

const FEATURES = [
  { icon: Vault, title: "Every vault in one place", body: "Track slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your own safe in a single portfolio." },
  { icon: PencilLine, title: "Add cards your way", body: "Type a slab in under a minute, or upload a spreadsheet of your whole collection. Any grader: PSA, BGS, SGC or CGC." },
  { icon: LineChart, title: "Portfolio value and P&L", body: "Your total value, cost basis and profit or loss by vault and by Sports vs. TCG. Set your own value per slab today." },
  { icon: Scale, title: "Net payout after fees", body: "See what you'd actually take home selling where each slab sits, with every platform fee shown line by line." },
];

const SOON = [
  { title: "PSA cert lookup", body: "Paste a cert number and the card details and slab photos fill in automatically. Pending PSA's API approval." },
  { title: "Live eBay comps", body: "Buy-It-Now and recent sold prices to keep values current. Until then, values are the ones you enter." },
  { title: "Arbitrage scanner (Flipper)", body: "Spots slabs listed below what they'd net in another vault after every fee. Built on live eBay comps." },
  { title: "Bulk cert import (Flipper)", body: "Paste up to 100 cert numbers at once. Built on PSA cert lookup." },
];

const EXPLAINERS = [
  {
    icon: BellRing,
    title: "What the watchlist tracks",
    body: "Each alert follows one card and grade you don't own yet. Set a target buy price and you get an email when the lowest eBay Buy-It-Now price plus shipping drops to it or below. Flipper can also alert on a minimum net arbitrage spread. Prices are checked once a day. Alerts start firing once live eBay comps ship; you can set them up now.",
  },
  {
    icon: FileText,
    title: "What's in the insurance PDF",
    body: "A printable inventory of every slab: card, grade, cert number, where it's stored, estimated value, cost and how each value was set (your value, market price or what you paid), plus totals for value, cost and gain or loss. Your name and the date go on top. Values are estimates, not an appraisal. Collector Pro and Flipper.",
  },
  {
    icon: FileSpreadsheet,
    title: "What's in the tax / cost-basis export",
    body: "A CSV with one row per slab: cert, grader, card details, grade, vault, acquired date, days held and short- or long-term, cost basis, current value and its source, selling fees, net payout, unrealized P&L in dollars and percent, and the best place to sell. Opens in Excel or Google Sheets for you or your tax preparer. Not tax advice. Collector Pro and Flipper.",
  },
];

const FAQ = [
  { q: "Do I need PSA or eBay accounts?", a: "No. Add slabs by hand or by spreadsheet today. PSA cert lookup and eBay comps are coming soon and will fill in details and prices automatically." },
  { q: "Do you hold my cards or log into my vaults?", a: "Never. You type in or upload what you own. SlabVault never asks for vault passwords and never touches your cards." },
  { q: "How is my collection valued right now?", a: "You can enter your own value for each slab. If you don't, we use your cost basis. Live market prices arrive with eBay comps." },
  { q: "What does Founding Member mean?", a: `The first ${FOUNDING_MEMBER_SEATS} paid members keep their launch price for as long as their subscription stays active, and get a direct line to the founder for feature requests.` },
  { q: "Can I cancel?", a: "Yes, anytime from Settings → Manage billing in the app. You keep access until the end of the period you paid for. There are no refunds for partial periods, except where required by law." },
  { q: "Can I delete my account?", a: "Yes. Settings → Delete my account permanently deletes your login and all your SlabVault data, and cancels any subscription." },
  { q: "How do I reach you?", a: `Email ${SUPPORT_EMAIL} for help, billing or feedback, or ${PRIVACY_EMAIL} for privacy and data requests. We reply within two business days.` },
  { q: "Who is it for?", a: "Adult collectors (18+) of graded sports cards and Pokémon / TCG slabs. It's a tracking tool, not financial advice." },
];

function MockDashboard() {
  const rows = [
    { t: "2023 Prizm Wembanyama Silver", g: "PSA 10", v: "$1,450", p: "+$500", vault: "PSA Vault" },
    { t: "1999 Base Set Charizard Holo", g: "BGS 9.5", v: "$3,100", p: "+$700", vault: "Safe" },
    { t: "2023 151 Charizard ex SIR", g: "PSA 10", v: "$640", p: "+$185", vault: "Courtyard" },
    { t: "2018 Update Ohtani RC", g: "SGC 9", v: "$210", p: "+$30", vault: "eBay Vault" },
  ];
  const bars = [
    { l: "Safe", w: "w-[58%]", c: "bg-emerald-400" },
    { l: "PSA Vault", w: "w-[27%]", c: "bg-sky-400" },
    { l: "Courtyard", w: "w-[11%]", c: "bg-amber-400" },
    { l: "eBay Vault", w: "w-[4%]", c: "bg-fuchsia-400" },
  ];
  return (
    <div aria-label="Example SlabVault dashboard" role="img" className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 shadow-2xl shadow-emerald-500/5">
      <div className="grid grid-cols-3 gap-3">
        {([["Portfolio value", "$5,400"], ["Cost basis", "$3,985"], ["Unrealized P&L", "+$1,415"]] as const).map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-800 p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">{k}</p>
            <p className={`mt-1 text-lg font-semibold ${v.startsWith("+") ? "text-emerald-400" : "text-slate-50"}`}>{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-1.5 rounded-lg border border-slate-800 p-3">
        <p className="text-[10px] uppercase tracking-wider text-slate-500">By vault</p>
        {bars.map((b) => (
          <div key={b.l} className="flex items-center gap-2 text-[11px] text-slate-400">
            <span className="w-20 shrink-0">{b.l}</span>
            <span className="h-2 flex-1 rounded bg-slate-800"><span className={`block h-2 rounded ${b.w} ${b.c}`} /></span>
          </div>
        ))}
      </div>
      <div className="mt-3 divide-y divide-slate-800 rounded-lg border border-slate-800">
        {rows.map((r) => (
          <div key={r.t} className="flex items-center justify-between gap-2 p-2.5 text-xs">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-100">{r.t}</p>
              <p className="text-[10px] text-slate-500">{r.g} · {r.vault}</p>
            </div>
            <div className="text-right">
              <p className="tabular font-semibold text-slate-100">{r.v}</p>
              <p className="tabular text-[10px] text-emerald-400">{r.p}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-[10px] text-slate-600">Example data</p>
    </div>
  );
}

export function Landing({ pricing }: { pricing: PublicPricing }) {
  const seats = pricing.foundingSeatsLeft;
  const plans = [
    {
      id: "free",
      name: "Free",
      price: "$0",
      note: "Forever",
      cta: { label: "Start free", href: "/login" },
      features: PLAN_FEATURES.free,
    },
    {
      id: "pro",
      name: "Collector Pro",
      price: pricing.pro.amount,
      note: `per ${pricing.pro.interval}`,
      cta: { label: "Get Collector Pro", href: "/checkout?plan=pro" },
      features: PLAN_FEATURES.pro,
      highlight: true,
    },
    {
      id: "flipper",
      name: "Flipper / Dealer",
      price: pricing.flipper.amount,
      note: `per ${pricing.flipper.interval}`,
      cta: { label: "Get Flipper", href: "/checkout?plan=flipper" },
      features: PLAN_FEATURES.flipper,
    },
  ];

  return (
    <div className="min-h-screen text-slate-200">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400"><Vault className="size-5" /></span>
          <span className="font-semibold text-slate-50">SlabVault</span>
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <a href="#pricing" className="hidden px-3 py-2 text-slate-300 hover:text-white sm:inline">Pricing</a>
          <a href="#faq" className="hidden px-3 py-2 text-slate-300 hover:text-white sm:inline">FAQ</a>
          <Link href="/login" className={ghost + " h-10"}>Sign in</Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 pb-16 pt-8 lg:grid-cols-2">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-200">
              <Sparkles className="size-3.5" /> Founding Member pricing is open
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
              Know what your slabs are <span className="text-emerald-400">actually</span> worth, in every vault.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-slate-300">
              One portfolio for graded sports cards and Pokémon / TCG slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your own safe. See your value, your profit, and what you&apos;d really take home after fees.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/login" className={primary}>Start free, no card needed</Link>
              <a href="#founding" className={amber}><Award className="size-4" />Claim a Founding Member spot</a>
            </div>
            <p className="mt-4 max-w-xl rounded-lg border border-sky-500/30 bg-sky-500/[0.06] px-3 py-2 text-sm text-sky-100">
              Values are entered by you (or default to what you paid) until live eBay comps arrive.
            </p>
            <p className="mt-3 text-xs text-slate-500">For collectors 18+. Fees shown line by line. Not financial advice.</p>
          </div>
          <MockDashboard />
        </section>

        <section className="border-y border-slate-800/80 bg-slate-950/40">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-semibold text-white">Everything in one place, starting today</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <div key={f.title} className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
                  <f.icon className="size-5 text-emerald-400" />
                  <h3 className="mt-3 font-semibold text-slate-100">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-slate-400">{f.body}</p>
                </div>
              ))}
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {SOON.map((s) => (
                <div key={s.title} className="flex flex-col gap-2 rounded-xl border border-dashed border-slate-700 p-5">
                  <span className="w-fit rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">{SOON_LABEL}</span>
                  <div>
                    <h3 className="font-semibold text-slate-100">{s.title}</h3>
                    <p className="mt-1 text-sm text-slate-400">{s.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-start gap-3 rounded-xl border border-slate-800 p-5 text-sm text-slate-400">
              <FileSpreadsheet className="mt-0.5 size-5 shrink-0 text-emerald-400" />
              <p>Already track your cards in a spreadsheet? Download our template from Add slabs → Spreadsheet, paste your columns in, and import up to 500 slabs at once. Problems are flagged row by row before anything is saved.</p>
            </div>
          </div>
        </section>

        <section id="whats-inside" className="mx-auto max-w-6xl scroll-mt-8 px-6 pt-16">
          <h2 className="text-2xl font-semibold text-white">What&apos;s inside</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {EXPLAINERS.map((e) => (
              <div key={e.title} className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
                <e.icon className="size-5 text-emerald-400" />
                <h3 className="mt-3 font-semibold text-slate-100">{e.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-slate-400">{e.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-6xl scroll-mt-8 px-6 py-16">
          <h2 className="text-2xl font-semibold text-white">Simple pricing</h2>
          <p className="mt-2 text-slate-400">Start free. Upgrade when your collection outgrows it. Cancel anytime.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {plans.map((p) => (
              <div key={p.id} className={`flex flex-col rounded-2xl border p-6 ${p.highlight ? "border-emerald-500/50 bg-emerald-500/[0.04]" : "border-slate-800 bg-slate-950/50"}`}>
                <p className="font-semibold text-slate-100">{p.name}</p>
                <p className="mt-2"><span className="text-4xl font-semibold tracking-tight text-white">{p.price}</span> <span className="text-sm text-slate-400">{p.note}</span></p>
                <PlanFeatureList features={p.features} className="mt-5 flex-1" />
                {p.id === "free" || pricing.billingEnabled ? (
                  <Link href={p.cta.href} className={`${p.highlight ? primary : ghost} mt-6`} data-plan={p.id}>{p.cta.label}</Link>
                ) : (
                  <span className={`${ghost} mt-6 cursor-not-allowed opacity-50`}>Coming soon</span>
                )}
              </div>
            ))}
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500"><Lock className="size-3.5" />Secure checkout by Stripe. Prices in USD. You&apos;ll create a free account first so your plan is attached to it.</p>
        </section>

        <section id="founding" className="mx-auto max-w-6xl scroll-mt-8 px-6 pb-16">
          <div className="flex flex-col gap-6 rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent p-8 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-amber-300"><Award className="size-4" />Founding Members</p>
              <h2 className="mt-2 text-2xl font-semibold text-white">Lock today&apos;s price for life, limited to the first {FOUNDING_MEMBER_SEATS}</h2>
              <p className="mt-2 text-slate-300">
                Subscribe to Collector Pro or Flipper now and your price never goes up for as long as your subscription stays active. Founding Members also get a direct line to the founder to shape what we build next.
              </p>
              <div className="mt-4 rounded-xl border border-slate-700/80 bg-slate-950/50 p-4">
                <p className="text-sm font-semibold text-slate-100">Working today: portfolio, P&amp;L, net payout after fees, CSV export, insurance PDF and watchlist setup.</p>
                <p className="mt-1 text-xs text-slate-400">Not built yet. Each is included in your plan at no extra cost when it ships:</p>
                <PlanFeatureList features={COMING_SOON_FEATURES} compact className="mt-3" />
              </div>
              {seats != null && (
                <p className="mt-3 text-sm font-medium text-amber-200">
                  {seats > 0 ? `${seats} of ${FOUNDING_MEMBER_SEATS} spots left` : "All founding spots are taken"}
                  <span className="ml-2 text-xs font-normal text-slate-400">Live count of paid members, updated every few minutes.</span>
                </p>
              )}
            </div>
            {pricing.billingEnabled && (seats == null || seats > 0) && (
              <div className="flex shrink-0 flex-col gap-2">
                <Link href="/checkout?plan=pro" className={amber}>Collector Pro · {pricing.pro.amount}/mo</Link>
                <Link href="/checkout?plan=flipper" className={ghost}>Flipper · {pricing.flipper.amount}/mo</Link>
              </div>
            )}
          </div>
        </section>

        <section id="faq" className="border-t border-slate-800/80">
          <div className="mx-auto max-w-3xl scroll-mt-8 px-6 py-16">
            <h2 className="text-2xl font-semibold text-white">Questions</h2>
            <dl className="mt-6 space-y-6">
              {FAQ.map((f) => (
                <div key={f.q}>
                  <dt className="font-semibold text-slate-100">{f.q}</dt>
                  <dd className="mt-1.5 text-sm leading-6 text-slate-400">{f.a}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/login" className={primary}>Start free</Link>
              <Link href="/calculator" className={ghost}>Try the fee calculator</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="flex items-center gap-2"><ShieldCheck className="size-4" />SlabVault · For adults 18+ · Not financial advice</p>
            <p>SlabVault is operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company.</p>
            <p>Contact: <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-slate-200">{SUPPORT_EMAIL}</a></p>
          </div>
          <nav className="flex gap-5" aria-label="Legal">
            <Link href="/privacy" className="hover:text-slate-200">Privacy</Link>
            <Link href="/terms" className="hover:text-slate-200">Terms</Link>
            <Link href="/support" className="hover:text-slate-200">Support</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
