/** A drawn slab: dark clear case, light grey label (generic name + grade), abstract gradient "card art". No real artwork. */
export function Slab({
  name,
  grader,
  grade,
  gradient,
  className = "",
  shine = true,
  delay = 0,
}: {
  name: string;
  grader?: string;
  grade: string;
  gradient: string;
  className?: string;
  shine?: boolean;
  delay?: number;
}) {
  return (
    <div className={`relative w-[150px] sm:w-[170px] ${className}`} aria-hidden="true">
      <div className="relative rounded-[14px] border border-white/15 bg-gradient-to-b from-white/[0.10] to-white/[0.03] p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur-sm">
        <div className="rounded-md bg-[#D9DEE5] px-2 py-1.5 text-[#1A2027]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[9px] font-semibold uppercase leading-[1.15] tracking-wide">{name}</span>{" "}
            <span className="shrink-0 whitespace-nowrap leading-none">
              {grader && <span className="text-[8px] font-bold uppercase tracking-wide">{grader}</span>}
              {grader && " "}
              <span className="font-display text-sm font-bold">{grade}</span>
            </span>
          </div>
          <div className="mt-1 h-1 w-14 rounded bg-[#1A2027]/25" />
        </div>
        <div className="relative mt-2 aspect-[5/7] overflow-hidden rounded-md" style={{ background: gradient }}>
          <div className="absolute inset-3 rounded border border-white/25" />
          <div className="absolute inset-x-6 bottom-6 top-10 rounded-full bg-white/10 blur-xl" />
          {shine && (
            <span
              className="vh-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              style={{ animationDelay: `${delay}s` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
