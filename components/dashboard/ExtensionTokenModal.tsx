"use client";
import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Trash2 } from "lucide-react";
import { createExtensionToken, listExtensionTokens, revokeExtensionToken } from "@/app/actions/extension";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { ExtensionToken } from "@/types/database";

export function ExtensionTokenModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tokens, setTokens] = useState<ExtensionToken[] | null>(null);
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const toast = useToast();
  const appUrl = typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    if (!open) return;
    setFresh(null);
    listExtensionTokens().then((r) => (r.ok ? setTokens(r.data) : toast("error", r.error)));
  }, [open, toast]);

  async function create() {
    setBusy(true);
    const r = await createExtensionToken(label || undefined);
    setBusy(false);
    if (!r.ok) return toast("error", r.error);
    setFresh(r.data.token);
    setLabel("");
    setTokens((t) => [r.data.record, ...(t ?? [])]);
  }

  async function revoke(id: string) {
    if (!confirm("Revoke this token? Any browser using it will be disconnected.")) return;
    const r = await revokeExtensionToken(id);
    if (!r.ok) return toast("error", r.error);
    setTokens((t) => (t ?? []).filter((x) => x.id !== id));
    toast("success", "Token revoked");
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast("error", "Couldn't copy — select and copy manually.");
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Chrome extension" description="One-click imports from PSA cert pages and fee-adjusted checks on eBay listings.">
      <div className="space-y-4 text-sm">
        <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-300">
          <li>Open <code className="text-slate-100">chrome://extensions</code>, turn on <b>Developer mode</b>, click <b>Load unpacked</b>, and pick the <code className="text-slate-100">chrome-extension</code> folder in your project.</li>
          <li>Click the SlabVault icon in your toolbar and paste the <b>App URL</b> and a <b>token</b> from below.</li>
          <li>Visit any <code className="text-slate-100">psacard.com/cert/…</code> page or an eBay graded-card listing.</li>
        </ol>

        <div>
          <Label>App URL</Label>
          <div className="flex gap-2">
            <Input readOnly value={appUrl} />
            <Button variant="secondary" size="icon" onClick={() => copy(appUrl, "url")} title="Copy">{copied === "url" ? <Check /> : <Copy />}</Button>
          </div>
        </div>

        {fresh && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3">
            <p className="mb-1.5 text-xs font-medium text-emerald-300">New token. Copy it now: it won&apos;t be shown again.</p>
            <div className="flex gap-2">
              <Input readOnly value={fresh} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button size="icon" onClick={() => copy(fresh, "tok")} title="Copy token">{copied === "tok" ? <Check /> : <Copy />}</Button>
            </div>
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label htmlFor="tok-label">New token label</Label>
            <Input id="tok-label" maxLength={60} placeholder="e.g. Desktop Chrome" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <Button onClick={create} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <KeyRound />}Create token</Button>
        </div>

        <div className="rounded-lg border border-slate-800">
          {tokens === null ? (
            <p className="p-4 text-center text-xs text-slate-500">Loading…</p>
          ) : tokens.length === 0 ? (
            <p className="p-4 text-center text-xs text-slate-500">No active tokens.</p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {tokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 p-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-200">{t.label} <span className="font-mono text-slate-500">…{t.token_hint}</span></p>
                    <p className="text-slate-500">Created {new Date(t.created_at).toLocaleDateString()} · {t.last_used_at ? `last used ${new Date(t.last_used_at).toLocaleString()}` : "never used"}</p>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => revoke(t.id)} title="Revoke"><Trash2 /></Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Dialog>
  );
}
