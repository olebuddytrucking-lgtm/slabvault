import { BinderView } from "@/components/legacy/BinderView";
import { LegacyFrame } from "@/components/legacy/LegacyFrame";
import { loadLegacyPage } from "@/lib/legacy/load";

export const dynamic = "force-dynamic";

export default async function LegacyBinderPage() {
  const d = await loadLegacyPage();
  return (
    <LegacyFrame active="binder" mode={d.mode} available={d.available} demo={d.demo}>
      <BinderView slabs={d.slabs} heirs={d.heirs} entries={d.entries} settings={d.settings} mode={d.mode} available={d.available} />
    </LegacyFrame>
  );
}
