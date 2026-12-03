import { Bell, ClipboardList, Heart, LineChart, Mail, Scale, ShieldCheck, Sparkles, Gauge, ScanBarcode } from "lucide-react";
import { FEATURE_CARDS, FEATURE_STATUS_LABEL, featureCardLine, type FeatureIcon } from "@/config/features";
import { container, eyebrow, h2, section } from "@/components/home/ui";

const ICONS: Record<FeatureIcon, typeof Bell> = { chart: LineChart, scale: Scale, shield: ShieldCheck, bell: Bell, mail: Mail, clipboard: ClipboardList, heart: Heart, sparkles: Sparkles, gauge: Gauge, scan: ScanBarcode };

export function FeatureGrid({ twa = false }: { twa?: boolean } = {}) {
  return (
    <section aria-labelledby="features-h" className={section}>
      <div className={container}>
        <p className={eyebrow}>Features</p>
        <h2 id="features-h" className={h2}>Built for people who actually hold slabs</h2>{" "}
        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURE_CARDS.map((f) => {
            const Icon = ICONS[f.icon];
            const live = f.status === "available";
            return (
              <li key={f.id} className="flex flex-col rounded-2xl border border-[#2A313C] bg-[#11161D] p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-[#F2B544]/15 text-[#F2B544]"><Icon className="size-5" aria-hidden /></span>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${live ? "bg-[#6FDD8B]/15 text-[#9BF0B0]" : "border border-[#2A313C] text-[#AEB8C4]"}`}>{FEATURE_STATUS_LABEL[f.status]}</span>
                </div>{" "}
                <h3 className="font-display mt-4 text-lg font-semibold text-[#E6EDF3]">{f.title}</h3>{" "}
                <p className="mt-1.5 text-sm leading-6 text-[#AEB8C4]">{featureCardLine(f, twa)}</p>
                {" "}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
