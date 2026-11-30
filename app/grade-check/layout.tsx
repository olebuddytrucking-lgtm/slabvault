import type { Metadata } from "next";
import { gcFontClass } from "@/lib/fonts";
import { getSessionContext } from "@/lib/data";
import { GcShell } from "@/components/grade-check/GcShell";

export const metadata: Metadata = {
  title: "Grade Check · Is this card worth grading? | SlabVault",
  description: "Photograph a raw card, get a likely grade range, the money math after fees, and one clear verdict: grade it, sell raw or keep.",
};

export default async function GradeCheckLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getSessionContext();
  return (
    <div className={`gc ${gcFontClass}`}>
      <GcShell signedIn={ctx.authenticated}>{children}</GcShell>
    </div>
  );
}
