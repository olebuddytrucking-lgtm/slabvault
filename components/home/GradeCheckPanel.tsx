import Link from "next/link";
import { Check } from "lucide-react";
import { WaitlistForm } from "@/components/home/WaitlistForm";
import { btnGold, container, eyebrow, h2, section } from "@/components/home/ui";

function PhoneMock() {
  const subs = [
    ["Centering", "8.5"],
    ["Corners", "9"],
    ["Edges", "8.5"],
    ["Surface", "9"],
  ];
  return (
    <div className="mx-auto w-[260px] rounded-[36px] border border-[#2A313C] bg-[#0A0D12] p-3 shadow-2xl" aria-hidden="true">
      <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-[#2A313C]" />
      <div className="rounded-[26px] bg-[#11161D] p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FFD27A]">Example</p>
        <p className="mt-2 text-[11px] uppercase tracking-wider text-[#9BA7B4]">Verdict</p>
        <p className="font-display text-2xl font-bold text-[#6FDD8B]">Grade it</p>
        <p className="mt-3 text-[11px] uppercase tracking-wider text-[#9BA7B4]">Likely grade</p>{" "}
        <p className="font-display text-lg font-semibold">PSA 8–9</p>
        <div className="mt-2 h-2 rounded-full bg-[#161B22]">
          <div className="ml-[58%] h-2 w-[28%] rounded-full bg-[#F2B544]" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {subs.map(([k, v]) => (
            <div key={k} className="rounded-xl border border-[#2A313C] bg-[#161B22] p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-[#9BA7B4]">{k}</p>
              <p className="font-display text-base font-semibold">{v}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 h-10 rounded-xl bg-[#F2B544]/90" />
      </div>
    </div>
  );
}

export function GradeCheckPanel({ live }: { live: boolean }) {
  const bullets = ["Centering measured from your photo", "Corners, edges and surface checked by AI", "Grading fees vs. likely value, so you know if it pays"];
  return (
    <section id="grade" className={`${section} scroll-mt-20`}>
      <div className={container}>
        <div className="grid grid-cols-1 items-center gap-10 rounded-[28px] border border-[#2A313C] bg-[#0D1117] p-6 sm:p-10 lg:grid-cols-[0.8fr_1.2fr]">
          <PhoneMock />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <p className={eyebrow}>Grade Check</p>{" "}
              {!live && <span className="rounded-full border border-[#F2B544]/50 bg-[#F2B544]/10 px-2.5 py-0.5 text-xs font-semibold text-[#FFD27A]">Coming soon</span>}
            </div>{" "}
            <h2 className={h2}>Snap a raw card. Know if it&apos;s worth grading.</h2>
            <p className="mt-4 max-w-xl text-[17px] leading-7 text-[#AEB8C4]">
              Take two photos of a raw card and get a likely grade range, the reasons behind it, and whether grading is worth the fee before you send it in.
            </p>
            <ul className="mt-5 space-y-2.5">
              {bullets.map((b) => (
                <li key={b} className="flex gap-2.5 text-[15px] text-[#E6EDF3]">
                  <Check className="mt-0.5 size-5 shrink-0 text-[#F2B544]" aria-hidden /> {b}
                  {" "}
                </li>
              ))}
            </ul>
            {live ? (
              <Link href="/grade-check" className={`${btnGold} mt-7`}>Check a card free</Link>
            ) : (
              <WaitlistForm />
            )}
            <p className="mt-4 text-xs text-[#9BA7B4]">Estimates only, not a promise of any grader&apos;s result.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
