import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { getSessionContext } from "@/lib/data";
import { ForgotPasswordForm } from "@/components/dashboard/ForgotPasswordForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Forgot password — SlabVault", robots: { index: false, follow: false } };

export default async function ForgotPasswordPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const ctx = await getSessionContext();
  if (ctx.authenticated) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <ForgotPasswordForm />
    </main>
  );
}
