import Link from "next/link";
import { Sparkles } from "lucide-react";
import { CountUp } from "@/components/home/CountUp";
import { Slab } from "@/components/home/Slab";
import { btnGold, btnOutline, container } from "@/components/home/ui";
import { EXAMPLE_TOTAL_GAIN, EXAMPLE_TOTAL_VALUE, HERO_SLABS } from "@/components/home/example-portfolio";

const LAYOUT = [
  { pos: "left-[4%] top-[6%]", rot: "-6deg", delay: 0 },
  { pos: "right-[2%] top-[0%]", rot: "5deg", delay: 1.5 },
  { pos: "left-[30%] top-[36%]", rot: "-2deg", delay: 3 },
];
const SLABS = HERO_SLABS.map((s, i) => ({ ...s, ...LAYOUT[i]! }));

function MiniChart() {
  return (
    <svg viewBox="0 0 220 70" className="mt-3 h-14 w-full" role="img" aria-label="Example portfolio value trending up">
      <defs>
        <linearGradient id="vh-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#F2B544" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#F2B544" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 58 L22 54 L44 56 L66 46 L88 48 L110 38 L132 40 L154 28 L176 30 L198 18 L220 12 L220 70 L0 70 Z" fill="url(#vh-fill)" />
      <path className="vh-draw" d="M0 58 L22 54 L44 56 L66 46 L88 48 L110 38 L132 40 L154 28 L176 30 L198 18 L220 12" fill="none" stroke="#F2B544" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Hero({ twa = false }: { twa?: boolean } = {}) {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_10%,rgba(242,181,68,0.10),transparent_55%)]" />
      <div className={`${container} relative grid grid-cols-1 items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_1fr]`}>
        <div>
          {!twa && (
          <p className="inline-flex items-center gap-2 rounded-full border border-[#F2B544]/40 bg-[#F2B544]/10 px-3.5 py-1.5 text-[13px] font-medium text-[#FFD27A]">
            <Sparkles className="size-4" aria-hidden /> Founding Member pricing is open
          </p>
          )}
          <h1 className="font-display mt-5 text-[40px] font-bold leading-[1.05] tracking-tight sm:text-[52px] lg:text-[60px]">
            Every slab.
            <br />
            Every vault.
            <br />
            <span className="text-[#F2B544]">One number.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-7 text-[#AEB8C4]">
            {twa
              ? "Track graded sports cards and Pokémon slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your own safe. See your value, your profit, and what you'd take home after fees."
              : "Track graded sports cards and Pokémon slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your own safe. See your value, your profit, and where you'd net the most if you sold today."}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/login" className={btnGold}>{twa ? "Sign in" : "Start free, no card needed"}</Link>
            <Link href="/calculator" className={btnOutline}>Try the fee calculator</Link>
          </div>
          <p className="mt-6 text-[13px] leading-6 text-[#9BA7B4]">
            Never asks for vault passwords · Fees shown line by line · Adults 18+ · Not financial advice
          </p>
        </div>

        <div className="relative mx-auto h-[440px] w-full max-w-[520px] sm:h-[480px]">
          {SLABS.map((s) => (
            <div key={s.id} className={`absolute ${s.pos}`}>
              <div className="vh-float" style={{ ["--vh-rot" as string]: s.rot, animationDelay: `${s.delay * 0.66}s` }}>
                <Slab name={s.label} grader={s.grader} grade={s.grade} gradient={s.gradient} delay={s.delay} />
              </div>
            </div>
          ))}
          <div className="absolute bottom-0 left-1/2 w-[290px] -translate-x-1/2 rounded-2xl border border-white/10 bg-[#11161D]/80 p-5 shadow-2xl backdrop-blur-md sm:left-auto sm:right-0 sm:translate-x-0">
            <p className="text-xs text-[#9BA7B4]">Portfolio value · example data</p>
            <p className="font-display mt-1 text-4xl font-bold tracking-tight">
              <CountUp to={EXAMPLE_TOTAL_VALUE} />
            </p>
            <p className="mt-1 text-sm font-medium text-[#6FDD8B]">+${EXAMPLE_TOTAL_GAIN.toLocaleString("en-US")} unrealized gain</p>
            <MiniChart />
          </div>
        </div>
      </div>
    </section>
  );
}

export function VaultStrip() {
  const pills = ["PSA Vault", "Courtyard", "eBay Vault", "Fanatics Collect"];
  return (
    <section aria-label="Supported locations" className="border-y border-[#2A313C] bg-[#0D1117]">
      <div className={`${container} flex flex-col items-start gap-4 py-6 sm:flex-row sm:items-center`}>
        <p className="shrink-0 text-sm font-medium text-[#9BA7B4]">One portfolio across</p>
        <ul className="flex flex-wrap gap-2">
          {pills.map((p) => (
            <li key={p} className="rounded-full border border-[#2A313C] bg-[#11161D] px-3.5 py-1.5 text-sm text-[#E6EDF3]">{p}</li>
          ))}
          <li className="rounded-full border border-[#F2B544] bg-[#11161D] px-3.5 py-1.5 text-sm text-[#FFD27A]">Your safe</li>
        </ul>
      </div>
    </section>
  );
}
