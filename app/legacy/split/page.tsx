import { FairSplitView } from "@/components/legacy/FairSplitView";
import { LegacyFrame } from "@/components/legacy/LegacyFrame";
import { loadLegacyPage } from "@/lib/legacy/load";

export const dynamic = "force-dynamic";

export default async function FairSplitPage() {
  const d = await loadLegacyPage();
  return (
    <LegacyFrame active="split" mode={d.mode} available={d.available} demo={d.demo}>
      <FairSplitView slabs={d.slabs} heirs={d.heirs} entries={d.entries} mode={d.mode} available={d.available} demo={d.demo} />
    </LegacyFrame>
  );
}
