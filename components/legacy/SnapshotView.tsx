"use client";
// Legacy snapshot (plan S4): download a printable PDF of the plan. Reads only.
import * as React from "react";
import { Download, FileText, ShieldAlert } from "lucide-react";
import { LEGACY_DISCLAIMER } from "@/config/legacy";
import { useToast } from "@/components/ui/toast";
import type { LegacyAccessMode } from "@/lib/legacy/types";
import { cn } from "@/lib/utils";
import { card, goldBtn, Toggle } from "@/components/legacy/ui";
import { LegacyUpgradeCard } from "@/components/legacy/UpgradeCard";
import { SNAPSHOT_PRIVATE_LABEL } from "@/lib/legacy/snapshot";

const LAST_KEY = "sv_legacy_last_snapshot";

export function SnapshotView({ mode, demo, slabCount, privateCount }: { mode: LegacyAccessMode; demo: boolean; slabCount: number; privateCount: number }) {
  const toast = useToast();
  const [includePrivate, setIncludePrivate] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [last, setLast] = React.useState<string | null>(null);
  React.useEffect(() => {
    try {
      setLast(localStorage.getItem(LAST_KEY));
    } catch {
      /* ignore */
    }
  }, []);

  if (mode !== "full") {
    return (
      <LegacyUpgradeCard feature="snapshot" mode={mode} demo={demo}>
        <p className="mt-2 max-w-2xl text-[15px] leading-6 text-[#9ba7b4]">The snapshot is a printable PDF of your whole plan: who gets what, where each slab is, your notes and your instructions for the family.</p>
      </LegacyUpgradeCard>
    );
  }

  const download = async () => {
    setBusy(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await fetch(`/api/legacy/snapshot?tz=${encodeURIComponent(tz)}&private=${includePrivate ? "1" : "0"}`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        toast("error", body?.error ?? "Couldn't build the snapshot right now. Please try again.");
        return;
      }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "slabvault-legacy-snapshot.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const now = new Date().toISOString();
      try {
        localStorage.setItem(LAST_KEY, now);
      } catch {
        /* ignore */
      }
      setLast(now);
    } catch {
      toast("error", "Couldn't download the snapshot. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className={cn(card, "p-5 sm:p-6")}>
        <h2 className="font-display flex items-center gap-2 text-xl font-semibold text-[#e6edf3]"><FileText className="size-5 text-[#f2b544]" />Your Legacy snapshot</h2>
        <p className="mt-1 max-w-2xl text-[15px] leading-6 text-[#aeb8c4]">A printable PDF of your plan for {slabCount} slab{slabCount === 1 ? "" : "s"}: your instructions, your attorney or executor, who gets what, where each slab is, and your notes. Print it and keep it with your papers.</p>
        <button type="button" onClick={download} disabled={busy} className={cn(goldBtn, "mt-4 min-h-14 w-full px-6 text-base sm:w-auto")}>
          <Download />{busy ? "Building your PDF…" : "Download my Legacy snapshot (PDF)"}
        </button>
        <p className="mt-2 text-[13px] text-[#9ba7b4]">
          {last ? <>Last downloaded on this device: {new Date(last).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.</> : "Not downloaded on this device yet."}
        </p>
        <div className="mt-4 max-w-xl">
          <Toggle
            id="snapshot-private"
            checked={includePrivate}
            onChange={setIncludePrivate}
            label="Include slabs I marked private"
            sub={privateCount ? `${privateCount} private slab${privateCount === 1 ? "" : "s"}, labelled "${SNAPSHOT_PRIVATE_LABEL}".` : `They're labelled "${SNAPSHOT_PRIVATE_LABEL}".`}
          />
        </div>
        <p className="mt-3 flex items-start gap-2 text-[14px] leading-6 text-[#f2d28b]"><ShieldAlert className="mt-1 size-4 shrink-0" />This is your own copy. Don&apos;t share it: it can include private slabs, account emails and where things are kept.</p>
      </section>
      <p className="text-[13px] leading-5 text-[#7d8894]">{LEGACY_DISCLAIMER}</p>
    </div>
  );
}
