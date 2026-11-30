import { getSessionContext } from "@/lib/data";
import { defaultSettings, loadGradeHome } from "@/lib/services/grade-check";
import { CheckFlow } from "@/components/grade-check/CheckFlow";

export const dynamic = "force-dynamic";

export default async function CheckPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const sp = await searchParams;
  const ctx = await getSessionContext();
  if (!ctx.authenticated || sp.demo === "1") return <CheckFlow settings={defaultSettings("demo")} demo freeLeft={null} />;
  const home = await loadGradeHome(ctx.store, ctx.userId, ctx.email);
  return <CheckFlow settings={home.settings} demo={home.setupPending} freeLeft={home.quota.remaining} />;
}
