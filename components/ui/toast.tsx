"use client";
import * as React from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastKind = "success" | "error" | "info";
interface ToastMsg {
  id: number;
  kind: ToastKind;
  title: string;
  body?: string;
}

const ToastContext = React.createContext<{ toast: (kind: ToastKind, title: string, body?: string) => void } | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastMsg[]>([]);
  const toast = React.useCallback((kind: ToastKind, title: string, body?: string) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { id, kind, title, body }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === "error" ? 7000 : 4500);
  }, []);
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end">
        {items.map((t) => {
          const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? AlertTriangle : Info;
          return (
            <div
              key={t.id}
              className={cn(
                "animate-pop-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-slate-900 p-3 shadow-2xl",
                t.kind === "success" && "border-emerald-500/40",
                t.kind === "error" && "border-rose-500/40",
                t.kind === "info" && "border-slate-700",
              )}
            >
              <Icon className={cn("mt-0.5 size-4 shrink-0", t.kind === "success" ? "text-emerald-400" : t.kind === "error" ? "text-rose-400" : "text-sky-400")} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-100">{t.title}</p>
                {t.body && <p className="mt-0.5 text-xs text-slate-400">{t.body}</p>}
              </div>
              <button onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} className="text-slate-500 hover:text-slate-200" aria-label="Dismiss">
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx.toast;
}
