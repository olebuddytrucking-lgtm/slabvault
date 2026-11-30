"use client";
import { useEffect, useRef, useState } from "react";

const fmt = (n: number, prefix: string) => `${prefix}${Math.round(n).toLocaleString("en-US")}`;

/** Counts from 0 to `to` the first time it scrolls into view. Server renders the final value (no-JS / reduced motion keep it). */
export function CountUp({ to, prefix = "$", className, duration = 1400 }: { to: number; prefix?: string; className?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    let raf = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - start) / duration);
          setValue(to * (1 - Math.pow(1 - p, 3)));
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        setValue(0);
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to, duration]);

  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">{fmt(value, prefix)}</span>
      <span className="sr-only">{fmt(to, prefix)}</span>
    </span>
  );
}
