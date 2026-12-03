import { LegacyFrame } from "@/components/legacy/LegacyFrame";
import { SnapshotView } from "@/components/legacy/SnapshotView";
import { loadLegacyPage } from "@/lib/legacy/load";

export const dynamic = "force-dynamic";

export default async function SnapshotPage() {
  const d = await loadLegacyPage();
  return (
    <LegacyFrame active="snapshot" mode={d.mode} available={d.available} demo={d.demo}>
      <SnapshotView mode={d.mode} demo={d.demo} slabCount={d.slabs.length} privateCount={d.entries.filter((e) => e.is_private).length} />
    </LegacyFrame>
  );
}
