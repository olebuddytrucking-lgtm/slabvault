import { notFound, redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { StoreError } from "@/lib/data/store";
import { ResultView } from "@/components/grade-check/ResultView";

export const dynamic = "force-dynamic";

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect(`/grade-check/demo/${id}`);
  let check;
  try {
    check = await ctx.store.getGradeCheck(ctx.userId, id);
  } catch (err) {
    if (err instanceof StoreError && err.code === "GC_SETUP") redirect(`/grade-check/demo/${id}`);
    throw err;
  }
  if (!check) notFound();
  const urls = check.front_image_path ? await ctx.store.gradeImageUrls([check.front_image_path]) : {};
  return <ResultView check={check} imageUrl={check.front_image_path ? (urls[check.front_image_path] ?? null) : null} />;
}
