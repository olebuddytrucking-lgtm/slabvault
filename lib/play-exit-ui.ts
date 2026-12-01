/**
 * Play-mode exit-optimizer visibility.
 * Website (non-Play) always keeps locked/Pro comparison UI.
 * In Play mode, a free account cannot act on other vaults, so those
 * locked rows, cells, and KPIs are hidden and only the current vault
 * breakdown is shown. Paid Play accounts that already have the optimizer
 * still see the full comparison.
 */
export function hideLockedExitUi(isTwa: boolean, exitOptimizer: boolean): boolean {
  return isTwa && !exitOptimizer;
}

export function visibleExitOptions<T extends { isCurrent: boolean }>(
  options: T[],
  isTwa: boolean,
  exitOptimizer: boolean,
): T[] {
  if (!hideLockedExitUi(isTwa, exitOptimizer)) return options;
  return options.filter((o) => o.isCurrent);
}
