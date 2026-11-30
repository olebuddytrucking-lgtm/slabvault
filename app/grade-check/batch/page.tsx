import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { canBatch } from "@/lib/grading/quota";
import { loadGradeHome } from "@/lib/services/grade-check";
import { BatchFlow } from "@/components/grade-check/BatchFlow";

export const dynamic = "force-dynamic";

/** Batch mode is Pro/Flipper only — enforced here on the server, not just by the button. */
export default async function BatchPage() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect("/login");
  const home = await loadGradeHome(ctx.store, ctx.userId, ctx.email);
  if (!canBatch(home.tier)) redirect("/upgrade?from=batch");
  if (home.setupPending) redirect("/grade-check");
  return <BatchFlow settings={home.settings} />;
}
