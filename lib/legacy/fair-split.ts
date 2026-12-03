/**
 * Fair Split (plan section 15). Pure and deterministic: no I/O, no randomness, no dates.
 *
 * Splits the slabs that don't have an heir yet as evenly as possible by estimated
 * market value (integer cents), on top of what the owner already chose:
 *   1. Lock every slab the owner already assigned (never moved; seeds each total).
 *   2. Greedy, largest first (ties: cert asc), each to the heir with the lowest total
 *      (ties: fewer slabs, then name, then id).
 *   3. Improve with a bounded local search over the unassigned slabs only (move one
 *      slab from the highest to the lowest heir, or swap one pair), accepting changes
 *      that lower max − min (then the spread of totals). With exactly 2 heirs, ≤ 300
 *      valued slabs and ≤ $200,000 to split, an exact subset-sum DP (in whole dollars)
 *      picks the best 2-way split first.
 *   4. Slabs with no estimate go last, to balance the slab counts.
 * Equal shares only. Nothing is saved here; the caller writes only after Accept.
 */

export interface SplitHeir {
  id: string;
  name: string;
}

export interface SplitSlab {
  id: string;
  cert: string;
  title: string;
  /** Estimated market value in integer cents; null = no estimate. */
  valueCents: number | null;
  /** The heir the owner already picked (locked), or null. */
  assignedHeirId: string | null;
}

export interface SplitHeirResult {
  heirId: string;
  name: string;
  slabIds: string[];
  totalCents: number;
  /** Share of the total value, 0–100 (one decimal). */
  sharePct: number;
}

export interface SplitResult {
  heirs: SplitHeirResult[];
  /** Slab id → heir id, for every slab (locked and suggested). */
  assignment: Record<string, string>;
  /** Slabs the suggestion would assign (were unassigned). */
  suggested: string[];
  locked: string[];
  noEstimate: string[];
  totalCents: number;
  differenceCents: number;
  differencePct: number;
  verdict: "very_even" | "close" | "uneven";
  /** "Very even", "Close" or "Uneven because … can't be split". */
  words: string;
  method: "exact" | "greedy" | "none";
}

export const SPLIT_LIMITS = {
  maxIterations: 2000,
  exactMaxSlabs: 300,
  exactMaxCents: 200_000 * 100,
} as const;

const byCert = (a: SplitSlab, b: SplitSlab) => a.cert.localeCompare(b.cert) || a.id.localeCompare(b.id);
const cents = (s: SplitSlab) => (s.valueCents != null && s.valueCents > 0 ? Math.round(s.valueCents) : 0);

export function moneyFromCents(c: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Math.round(c / 100));
}

interface State {
  heirs: SplitHeir[];
  total: Map<string, number>;
  count: Map<string, number>;
  owner: Map<string, string>;
}

function lowest(st: State): SplitHeir {
  return [...st.heirs].sort(
    (a, b) =>
      st.total.get(a.id)! - st.total.get(b.id)! ||
      st.count.get(a.id)! - st.count.get(b.id)! ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  )[0]!;
}

function give(st: State, s: SplitSlab, heirId: string) {
  const prev = st.owner.get(s.id);
  if (prev) {
    st.total.set(prev, st.total.get(prev)! - cents(s));
    st.count.set(prev, st.count.get(prev)! - 1);
  }
  st.owner.set(s.id, heirId);
  st.total.set(heirId, st.total.get(heirId)! + cents(s));
  st.count.set(heirId, st.count.get(heirId)! + 1);
}

function spread(st: State): [number, number] {
  const t = st.heirs.map((h) => st.total.get(h.id)!);
  const max = Math.max(...t);
  const min = Math.min(...t);
  const mean = t.reduce((a, b) => a + b, 0) / t.length;
  return [max - min, t.reduce((a, v) => a + (v - mean) ** 2, 0)];
}

const better = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1] - 1e-6);

/** Exact best 2-way split of `items` (in whole dollars) given starting totals a and b. Returns ids for heir A. */
function exactTwoWay(items: SplitSlab[], a: number, b: number): Set<string> {
  const dollars = items.map((s) => Math.round(cents(s) / 100));
  const T = dollars.reduce((x, y) => x + y, 0);
  // by[s] = 1 + index of the item that first made sum s reachable (0 = unreachable); sum 0 is reachable with nothing.
  const by = new Int16Array(T + 1);
  const reach = new Uint8Array(T + 1);
  reach[0] = 1;
  dollars.forEach((v, i) => {
    if (v <= 0) return;
    for (let s = T; s >= v; s--) {
      if (!reach[s] && reach[s - v]) {
        reach[s] = 1;
        by[s] = i + 1;
      }
    }
  });
  // Heir A gets x: minimise |(a + x) − (b + T − x)|, ties: smaller x (deterministic).
  const target = (b / 100 - a / 100 + T) / 2;
  let best = 0;
  for (let s = 0; s <= T; s++) if (reach[s] && Math.abs(s - target) < Math.abs(best - target)) best = s;
  const pick = new Set<string>();
  let s = best;
  while (s > 0) {
    const i = by[s]! - 1;
    pick.add(items[i]!.id);
    s -= dollars[i]!;
  }
  return pick;
}

export function suggestFairSplit(heirsIn: SplitHeir[], slabsIn: SplitSlab[]): SplitResult {
  const heirs = [...heirsIn].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const heirIds = new Set(heirs.map((h) => h.id));
  const st: State = { heirs, total: new Map(), count: new Map(), owner: new Map() };
  for (const h of heirs) {
    st.total.set(h.id, 0);
    st.count.set(h.id, 0);
  }
  const locked: SplitSlab[] = [];
  const free: SplitSlab[] = [];
  for (const s of slabsIn) (s.assignedHeirId && heirIds.has(s.assignedHeirId) ? locked : free).push(s);
  // An assignment to someone not on the list (shouldn't happen) is treated as unassigned.

  let method: SplitResult["method"] = "none";
  if (heirs.length >= 1) {
    for (const s of locked) give(st, s, s.assignedHeirId!);
    const valued = free.filter((s) => cents(s) > 0).sort((a, b) => cents(b) - cents(a) || byCert(a, b));
    const noValue = free.filter((s) => cents(s) === 0).sort(byCert);

    const freeTotal = valued.reduce((t, s) => t + cents(s), 0);
    if (heirs.length === 2 && valued.length > 0 && valued.length <= SPLIT_LIMITS.exactMaxSlabs && freeTotal <= SPLIT_LIMITS.exactMaxCents) {
      const [A, B] = heirs as [SplitHeir, SplitHeir];
      const toA = exactTwoWay(valued, st.total.get(A.id)!, st.total.get(B.id)!);
      for (const s of valued) give(st, s, toA.has(s.id) ? A.id : B.id);
      method = "exact";
    } else if (valued.length > 0) {
      for (const s of valued) give(st, s, lowest(st).id);
      method = "greedy";
    }

    // Local search (also polishes the whole-dollar DP at cent level).
    if (heirs.length >= 2 && valued.length > 0) {
      const ordered = [...heirs];
      for (let it = 0; it < SPLIT_LIMITS.maxIterations; it++) {
        ordered.sort((a, b) => st.total.get(a.id)! - st.total.get(b.id)! || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
        const lo = ordered[0]!;
        const hi = ordered[ordered.length - 1]!;
        const base = spread(st);
        let bestMove: (() => void) | null = null;
        let bestScore = base;
        const hiSlabs = valued.filter((s) => st.owner.get(s.id) === hi.id);
        const loSlabs = valued.filter((s) => st.owner.get(s.id) === lo.id);
        for (const s of hiSlabs) {
          give(st, s, lo.id);
          const sc = spread(st);
          give(st, s, hi.id);
          if (better(sc, bestScore)) {
            bestScore = sc;
            bestMove = () => give(st, s, lo.id);
          }
        }
        for (const s of hiSlabs) {
          for (const t of loSlabs) {
            if (cents(s) <= cents(t)) continue;
            give(st, s, lo.id);
            give(st, t, hi.id);
            const sc = spread(st);
            give(st, s, hi.id);
            give(st, t, lo.id);
            if (better(sc, bestScore)) {
              bestScore = sc;
              bestMove = () => {
                give(st, s, lo.id);
                give(st, t, hi.id);
              };
            }
          }
        }
        if (!bestMove) break;
        bestMove();
      }
    }

    for (const s of noValue) {
      const h = [...heirs].sort((a, b) => st.count.get(a.id)! - st.count.get(b.id)! || st.total.get(a.id)! - st.total.get(b.id)! || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))[0]!;
      give(st, s, h.id);
    }
  }

  const totalCents = heirs.reduce((t, h) => t + st.total.get(h.id)!, 0);
  const totals = heirs.map((h) => st.total.get(h.id)!);
  const differenceCents = heirs.length ? Math.max(...totals) - Math.min(...totals) : 0;
  const differencePct = totalCents > 0 ? Math.round((differenceCents / totalCents) * 1000) / 10 : 0;
  const verdict: SplitResult["verdict"] = differencePct < 2 ? "very_even" : differencePct < 5 ? "close" : "uneven";
  let words = verdict === "very_even" ? "Very even" : "Close";
  if (verdict === "uneven") {
    const biggest = [...slabsIn].sort((a, b) => cents(b) - cents(a) || byCert(a, b))[0];
    const lockedGap = locked.length > 0 && free.every((s) => cents(s) === 0);
    words = lockedGap || !biggest ? "Uneven because of the slabs you already chose" : `Uneven because ${biggest.title} can't be split`;
  }
  const assignment: Record<string, string> = {};
  for (const [k, v] of st.owner) assignment[k] = v;
  return {
    heirs: heirs.map((h) => ({
      heirId: h.id,
      name: h.name,
      slabIds: slabsIn.filter((s) => st.owner.get(s.id) === h.id).map((s) => s.id),
      totalCents: st.total.get(h.id)!,
      sharePct: totalCents > 0 ? Math.round((st.total.get(h.id)! / totalCents) * 1000) / 10 : 0,
    })),
    assignment,
    suggested: free.filter((s) => st.owner.has(s.id)).map((s) => s.id),
    locked: locked.map((s) => s.id),
    noEstimate: slabsIn.filter((s) => cents(s) === 0).map((s) => s.id),
    totalCents,
    differenceCents,
    differencePct,
    verdict,
    words,
    method,
  };
}

/** Totals for any assignment (used after the owner tweaks a suggestion by hand). */
export function summarizeAssignment(heirsIn: SplitHeir[], slabs: SplitSlab[], assignment: Record<string, string | null | undefined>) {
  const heirs = [...heirsIn].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const total = new Map(heirs.map((h) => [h.id, 0]));
  const count = new Map(heirs.map((h) => [h.id, 0]));
  for (const s of slabs) {
    const h = assignment[s.id];
    if (h && total.has(h)) {
      total.set(h, total.get(h)! + cents(s));
      count.set(h, count.get(h)! + 1);
    }
  }
  const sum = [...total.values()].reduce((a, b) => a + b, 0);
  const t = [...total.values()];
  const diff = t.length ? Math.max(...t) - Math.min(...t) : 0;
  const pct = sum > 0 ? Math.round((diff / sum) * 1000) / 10 : 0;
  return {
    heirs: heirs.map((h) => ({ heirId: h.id, name: h.name, totalCents: total.get(h.id)!, count: count.get(h.id)!, sharePct: sum > 0 ? Math.round((total.get(h.id)! / sum) * 1000) / 10 : 0 })),
    totalCents: sum,
    differenceCents: diff,
    differencePct: pct,
    verdict: (pct < 2 ? "very_even" : pct < 5 ? "close" : "uneven") as SplitResult["verdict"],
  };
}

/** "$212 apart, 3.1% of the total" */
export function differenceText(differenceCents: number, differencePct: number): string {
  if (differenceCents === 0) return "Exactly even";
  return `${moneyFromCents(differenceCents)} apart, ${differencePct}% of the total`;
}
