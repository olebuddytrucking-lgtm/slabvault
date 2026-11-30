import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { loadGradeHome } from "@/lib/services/grade-check";
import { GradeCheckHome } from "@/components/grade-check/GradeCheckHome";

export const dynamic = "force-dynamic";

export default async function GradeCheckPage() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect("/grade-check/demo");
  const data = await loadGradeHome(ctx.store, ctx.userId, ctx.email);
  return <GradeCheckHome data={data} demo={false} />;
}
