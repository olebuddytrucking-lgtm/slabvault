import { notFound } from "next/navigation";
import { demoGradeChecks, demoImageUrl } from "@/lib/data/grade-demo";
import { ResultView } from "@/components/grade-check/ResultView";

export default async function DemoResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const check = demoGradeChecks("demo").find((c) => c.id === id);
  if (!check) notFound();
  return <ResultView check={check} imageUrl={check.front_image_path ? demoImageUrl(check.front_image_path) : null} demo />;
}
