"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";
import type { ActionResult } from "@/types/database";

/** Wraps a server action with pending state, toast feedback and a router refresh. */
export function useAction() {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  function run<T>(
    fn: () => Promise<ActionResult<T>>,
    opts: { success?: string | ((d: T) => string); onSuccess?: (d: T) => void; onError?: (e: string) => void; refresh?: boolean } = {},
  ) {
    start(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          const msg = typeof opts.success === "function" ? opts.success(res.data) : opts.success;
          if (msg) toast("success", msg);
          opts.onSuccess?.(res.data);
          if (opts.refresh !== false) router.refresh();
        } else {
          toast("error", res.error);
          opts.onError?.(res.error);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Something went wrong";
        toast("error", msg);
        opts.onError?.(msg);
      }
    });
  }

  return { pending, run };
}
