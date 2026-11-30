"use client";
import { useEffect, useState } from "react";
import { FileText, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";

const NAME_KEY = "slabvault.insuranceOwnerName";

/** One-tap insurance PDF (Pro & Flipper). Free users are sent to the upgrade screen. */
export function InsuranceReportButton({ allowed, email, onUpgrade }: { allowed: boolean; email: string | null; onUpgrade: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    try {
      setName(window.localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* private mode */
    }
  }, []);

  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const href = `/api/reports/insurance?${new URLSearchParams({ owner: name.trim(), tz }).toString()}`;

  const remember = () => {
    try {
      window.localStorage.setItem(NAME_KEY, name.trim());
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className="h-12 min-h-12 sm:h-8 sm:min-h-8"
        onClick={() => (allowed ? setOpen(true) : onUpgrade())}
        title="Insurance report (PDF)"
      >
        {allowed ? <FileText /> : <Lock className="text-amber-400" />}
        <span className="hidden md:inline">Insurance PDF</span>
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Insurance report" description="A PDF of every slab with grade, cert, location, value and cost, plus totals. Good for your insurer or your records.">
        <div className="space-y-4">
          <div>
            <Label htmlFor="ins-owner">Name on the report</Label>
            <Input
              id="ins-owner"
              className="h-12 text-base sm:text-sm"
              maxLength={80}
              autoComplete="name"
              placeholder={email ?? "Your full name"}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-slate-500">Leave blank to use your account email. Values are estimates, not an appraisal.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className="h-12" onClick={() => setOpen(false)}>Cancel</Button>
            <a
              href={href}
              onClick={() => {
                remember();
                setTimeout(() => setOpen(false), 300);
              }}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 text-sm font-medium text-slate-950 hover:bg-emerald-400"
            >
              <FileText className="size-4" />Download PDF
            </a>
          </div>
        </div>
      </Dialog>
    </>
  );
}
