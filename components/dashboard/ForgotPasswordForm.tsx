"use client";
import { useState } from "react";
import Link from "next/link";
import { Loader2, Mail, Vault } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      const text = data?.message ?? "If an account exists for that email, you'll get a reset link shortly.";
      if (res.status === 400) setErr(text);
      else if (res.status === 429) setErr(text);
      else setMsg(text);
    } catch {
      setErr("Couldn't send the request. Check your connection and try again.");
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
            <p className="font-semibold text-slate-50">Reset your password</p>
            <p className="text-xs text-slate-400">We'll email a one-time link if an account exists.</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {err && <p className="text-xs text-rose-400">{err}</p>}
          {msg && <p className="text-xs text-emerald-400">{msg}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Mail />}
            Send reset link
          </Button>
        </form>
        <Link href="/login" className="block w-full text-center text-xs text-slate-400 hover:text-slate-200">
          Back to sign in
        </Link>
      </CardContent>
    </Card>
  );
}
