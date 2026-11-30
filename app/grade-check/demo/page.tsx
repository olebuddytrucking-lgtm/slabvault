import type { Metadata } from "next";
import { demoHome } from "@/lib/services/grade-check";
import { GradeCheckHome } from "@/components/grade-check/GradeCheckHome";

export const metadata: Metadata = { title: "Grade Check demo | SlabVault" };

/** Public demo: sample checks, demo analysis, nothing stored. */
export default function GradeCheckDemoPage() {
  return <GradeCheckHome data={demoHome()} demo />;
}
