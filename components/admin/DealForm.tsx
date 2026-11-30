"use client";
import { useState, useTransition } from "react";
import { createDeal, setDealActive, updateDeal } from "@/app/actions/deals";

const input = "h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 focus:border-emerald-500/60 focus:outline-none";
const label = "mb-1 block text-xs font-medium text-slate-400";
const btn = "inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:opacity-60";

export function DealForm() {
  const [platform, setPlatform] = useState("ebay");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="mt-6 grid gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:grid-cols-2"
      action={(fd) =>
        start(async () => {
          const res = await createDeal(Object.fromEntries(fd.entries()));
          setMsg(res.ok ? { ok: true, text: "Deal saved." } : { ok: false, text: res.error });
        })
      }
    >
      <h2 className="text-lg font-semibold text-white sm:col-span-2">Add a deal</h2>
      <div className="sm:col-span-2"><label className={label} htmlFor="d-title">Title</label><input id="d-title" name="title" required className={input} placeholder="2023 Rookie Silver" /></div>
      <div><label className={label} htmlFor="d-grader">Grader</label>
        <select id="d-grader" name="grader" className={input} defaultValue="PSA">{["PSA", "BGS", "SGC", "CGC", "TAG", "other"].map((g) => <option key={g}>{g}</option>)}</select></div>
      <div><label className={label} htmlFor="d-grade">Grade</label><input id="d-grade" name="grade" required className={input} placeholder="10" /></div>
      <div><label className={label} htmlFor="d-platform">Platform</label>
        <select id="d-platform" name="platform" className={input} value={platform} onChange={(e) => setPlatform(e.target.value)}>
          <option value="ebay">eBay (EPN link built for you)</option>
          <option value="fanatics_collect">Fanatics Collect (paste Impact link)</option>
          <option value="other">Other</option>
        </select></div>
      <div><label className={label} htmlFor="d-price">Price ($)</label><input id="d-price" name="price" type="number" step="0.01" min="0.01" required className={input} /></div>
      <div className="sm:col-span-2"><label className={label} htmlFor="d-url">Listing URL</label><input id="d-url" name="listingUrl" type="url" required className={input} placeholder="https://www.ebay.com/itm/…" /></div>
      {platform !== "ebay" && (
        <div className="sm:col-span-2"><label className={label} htmlFor="d-aff">{platform === "fanatics_collect" ? "Impact tracking link (stored as-is)" : "Affiliate link (optional; listing URL used if blank)"}</label><input id="d-aff" name="pastedAffiliateUrl" type="url" className={input} /></div>
      )}
      <div><label className={label} htmlFor="d-median">Recent sales median ($, optional)</label><input id="d-median" name="recentSalesMedian" type="number" step="0.01" min="0" className={input} /></div>
      <div><label className={label} htmlFor="d-src">Median source (required to show &quot;% under&quot;)</label><input id="d-src" name="medianSource" className={input} placeholder="e.g. eBay sold, last 90 days" /></div>
      <div><label className={label} htmlFor="d-exp">Expires in (days)</label><input id="d-exp" name="expiresInDays" type="number" min="1" max="90" defaultValue="14" className={input} /></div>
      <div className="flex items-end"><button type="submit" disabled={pending} className={`${btn} w-full bg-emerald-500 text-slate-950 hover:bg-emerald-400`}>{pending ? "Saving…" : "Save deal"}</button></div>
      {msg && <p role="status" className={`sm:col-span-2 text-sm ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</p>}
      <p className="text-xs text-slate-500 sm:col-span-2">Cards use generated art, never the listing photo. A discount shows only when you enter both a median and where it came from.</p>
    </form>
  );
}

export function DealRow({
  deal,
  summary,
  status,
}: {
  deal: { id: string; title: string; price: number; recent_sales_median: number | null; median_source: string | null; is_active: boolean };
  summary: string;
  status: string;
}) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium text-slate-100">{deal.title}</p>
          <p className="text-xs text-slate-400">{summary} · {status}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={`${btn} border border-slate-700 text-slate-200`} onClick={() => setOpen((v) => !v)} aria-expanded={open}>Edit</button>
          <button
            type="button"
            disabled={pending}
            className={`${btn} border border-slate-700 ${deal.is_active ? "text-rose-300" : "text-emerald-300"}`}
            onClick={() => start(async () => {
              const r = await setDealActive(deal.id, !deal.is_active);
              setMsg(r.ok ? null : r.error);
            })}
          >
            {deal.is_active ? "Expire" : "Reactivate"}
          </button>
        </div>
      </div>
      {open && (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          action={(fd) => start(async () => {
            const r = await updateDeal({ id: deal.id, ...Object.fromEntries(fd.entries()) });
            setMsg(r.ok ? "Saved." : r.error);
          })}
        >
          <div className="sm:col-span-2"><label className={label}>Title<input name="title" defaultValue={deal.title} className={input} /></label></div>
          <div><label className={label}>Price ($)<input name="price" type="number" step="0.01" defaultValue={deal.price} className={input} /></label></div>
          <div><label className={label}>Extend: expires in (days)<input name="expiresInDays" type="number" min="1" max="90" className={input} placeholder="leave blank to keep" /></label></div>
          <div><label className={label}>Recent sales median ($)<input name="recentSalesMedian" type="number" step="0.01" defaultValue={deal.recent_sales_median ?? ""} className={input} /></label></div>
          <div><label className={label}>Median source<input name="medianSource" defaultValue={deal.median_source ?? ""} className={input} /></label></div>
          <div className="sm:col-span-2"><button type="submit" disabled={pending} className={`${btn} bg-emerald-500 text-slate-950`}>Save changes</button></div>
        </form>
      )}
      {msg && <p role="status" className="mt-2 text-sm text-slate-300">{msg}</p>}
    </div>
  );
}
