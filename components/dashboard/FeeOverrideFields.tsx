"use client";
/** "Fees unknown, enter your own" form for the extra locations. Only rendered behind buybackVaultsEnabled(), so it stays out of the browser bundle while the flag is off. */
import { Input, Label } from "@/components/ui/input";
import { FEES_UNKNOWN_LABEL } from "@/lib/custody";

type Setter = (v: string) => void;
export function FeeOverrideFields({ sellerPct, setSellerPct, flatFee, setFlatFee, shipFee, setShipFee, withdrawFee, setWithdrawFee }: {
  sellerPct: string; setSellerPct: Setter; flatFee: string; setFlatFee: Setter; shipFee: string; setShipFee: Setter; withdrawFee: string; setWithdrawFee: Setter;
}) {
  return (
  <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
    <p className="text-xs font-medium text-slate-300">{FEES_UNKNOWN_LABEL}</p>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div>
        <Label htmlFor="ov-seller">Seller fee (%)</Label>
        <Input id="ov-seller" inputMode="decimal" value={sellerPct} onChange={(e) => setSellerPct(e.target.value)} placeholder="e.g. 6" />
      </div>
      <div>
        <Label htmlFor="ov-flat">Flat fee ($)</Label>
        <Input id="ov-flat" inputMode="decimal" value={flatFee} onChange={(e) => setFlatFee(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="ov-ship">Shipping ($)</Label>
        <Input id="ov-ship" inputMode="decimal" value={shipFee} onChange={(e) => setShipFee(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="ov-wd">Withdrawal ($)</Label>
        <Input id="ov-wd" inputMode="decimal" value={withdrawFee} onChange={(e) => setWithdrawFee(e.target.value)} />
      </div>
    </div>
    <p className="mt-1 text-[11px] text-slate-500">Enter a seller fee as a percent of sale price (6 means 6%). Saved on this location for you only.</p>
  </div>
  );
}
