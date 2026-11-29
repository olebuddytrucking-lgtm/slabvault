import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { getSessionContext } from "@/lib/data";
import { ResetPasswordForm } from "@/components/dashboard/ResetPasswordForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Set a new password — SlabVault", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/");
  const ctx = await getSessionContext();
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <ResetPasswordForm initialError={error ?? null} hasSession={ctx.authenticated} />
    </main>
  );
}
