"use client";
import { useState } from "react";
import { EXAMPLE_SLABS, gradeText, type ExampleLoc } from "@/components/home/example-portfolio";
import { VALUE_SOURCE_SENTENCE } from "@/lib/value-source";

type Loc = "all" | ExampleLoc;
const TABS: { id: Loc; label: string }[] = [
  { id: "all", label: "All" },
  { id: "psa_vault", label: "PSA Vault" },
  { id: "courtyard", label: "Courtyard" },
  { id: "ebay_vault", label: "eBay Vault" },
  { id: "fanatics", label: "Fanatics Collect" },
  { id: "physical", label: "Your safe" },
];
const ROWS = EXAMPLE_SLABS;
const LOC_LABEL: Record<Exclude<Loc, "all">, string> = { psa_vault: "PSA Vault", courtyard: "Courtyard", ebay_vault: "eBay Vault", fanatics: "Fanatics Collect", physical: "Your safe" };
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

export function DashboardPreview() {
  const [tab, setTab] = useState<Loc>("all");
  const rows = tab === "all" ? ROWS : ROWS.filter((r) => r.loc === tab);
  const value = rows.reduce((s, r) => s + r.value, 0);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const gain = value - cost;
  return (
    <div className="rounded-3xl border border-[#2A313C] bg-[#11161D] p-4 sm:p-6">
      <div role="tablist" aria-label="Filter by location" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 shrink-0 rounded-full border px-3.5 text-sm transition-colors ${tab === t.id ? "border-[#F2B544] bg-[#F2B544]/10 text-[#FFD27A]" : "border-[#2A313C] text-[#AEB8C4] hover:text-[#E6EDF3]"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {([["Portfolio value", usd(value), false], ["Cost basis", usd(cost), false], ["Unrealized gain", `${gain >= 0 ? "+" : "−"}${usd(Math.abs(gain))}`, true]] as const).map(([k, v, g]) => (
          <div key={k} className="rounded-xl border border-[#2A313C] bg-[#161B22] p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-[#9BA7B4]">{k}</p>
            <p className={`font-display tabular mt-1 text-2xl font-semibold ${g ? "text-[#6FDD8B]" : "text-[#E6EDF3]"}`}>{v}</p>
          </div>
        ))}
      </div>
      <div role="tabpanel" aria-label={`${TABS.find((t) => t.id === tab)?.label} slabs`}>
      <ul className="mt-4 divide-y divide-[#2A313C] rounded-xl border border-[#2A313C]">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 p-3.5">
            <div className="min-w-0">
              <p className="truncate text-[15px] font-medium text-[#E6EDF3]">{r.title}</p>{" "}
              <p className="text-xs text-[#9BA7B4]">{gradeText(r)} · {LOC_LABEL[r.loc]}</p>
            </div>
            <div className="text-right">
              <p className="tabular font-semibold text-[#E6EDF3]">{usd(r.value)}</p>
              <p className="tabular text-xs text-[#6FDD8B]">+{usd(r.value - r.cost)}</p>
            </div>
          </li>
        ))}
      </ul>
      </div>
      <p className="mt-3 text-center text-xs text-[#9BA7B4]">Example data. {VALUE_SOURCE_SENTENCE}</p>
    </div>
  );
}
