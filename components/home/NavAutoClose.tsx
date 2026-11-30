"use client";
import { useEffect } from "react";

/** Closes the CSS-only mobile menu after a link tap, on Escape, or on a hash change. */
export function NavAutoClose({ toggleId }: { toggleId: string }) {
  useEffect(() => {
    const box = () => document.getElementById(toggleId) as HTMLInputElement | null;
    const close = () => {
      const el = box();
      if (el?.checked) el.checked = false;
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-nav-menu] a")) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", close);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", close);
    };
  }, [toggleId]);
  return null;
}
