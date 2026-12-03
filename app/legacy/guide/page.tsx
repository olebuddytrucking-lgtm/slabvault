import { HeirGuideView } from "@/components/legacy/HeirGuideView";
import { LegacyFrame } from "@/components/legacy/LegacyFrame";
import { loadLegacyPage } from "@/lib/legacy/load";

export const dynamic = "force-dynamic";

export default async function HeirGuidePage() {
  const d = await loadLegacyPage();
  return (
    <LegacyFrame active="guide" mode={d.mode} available={d.available} demo={d.demo}>
      <HeirGuideView guide={d.guide} />
    </LegacyFrame>
  );
}
