"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Mail, Vault } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function LoginForm({ initialError, plan = null }: { initialError: string | null; plan?: "pro" | "flipper" | null }) {
  const next = plan ? `/checkout?plan=${plan}` : "/";
  const callback = () => `${window.location.origin}/auth/callback${plan ? `?next=${encodeURIComponent(next)}` : ""}`;
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"magic" | "password">("magic");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(initialError);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const supabase = createSupabaseBrowserClient();
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback() } });
        if (error) throw error;
        setMsg("Check your inbox for a sign-in link.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message.toLowerCase().includes("invalid login")) {
            const { error: signUpErr } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback() } });
            if (signUpErr) throw signUpErr;
            setMsg("Account created — confirm your email, then sign in.");
            return;
          }
          throw error;
        }
        if (plan) {
          window.location.href = next;
          return;
        }
        router.replace("/");
        router.refresh();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardContent className="space-y-5 p-6">
        <div className="flex items-center gap-2">
          <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400"><Vault className="size-5" /></div>
          <div>
            <p className="font-semibold text-slate-50">SlabVault</p>
            <p className="text-xs text-slate-400">Cross-vault portfolio & arbitrage</p>
          </div>
        </div>
        {plan && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            Sign in or create a free account, then you&apos;ll go straight to secure checkout for {plan === "pro" ? "Collector Pro" : "Flipper / Dealer"}.
          </p>
        )}
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode === "password" && (
            <div>
              <Label htmlFor="pw">Password</Label>
              <Input id="pw" type="password" required minLength={8} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Link href="/forgot-password" className="mt-1 inline-block text-xs text-slate-400 hover:text-slate-200">
                Forgot password?
              </Link>
            </div>
          )}
          {err && <p className="text-xs text-rose-400">{err}</p>}
          {msg && <p className="text-xs text-emerald-400">{msg}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Mail />}
            {mode === "magic" ? "Email me a sign-in link" : "Sign in / Create account"}
          </Button>
        </form>
        <button className="w-full text-center text-xs text-slate-400 hover:text-slate-200" onClick={() => setMode(mode === "magic" ? "password" : "magic")}>
          {mode === "magic" ? "Use a password instead" : "Use a magic link instead"}
        </button>
      </CardContent>
    </Card>
  );
}
