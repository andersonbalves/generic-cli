export interface ViewportWindow {
  readonly start: number;
  readonly end: number;
  readonly above: number;
  readonly below: number;
}

/**
 * Computes a sliding viewport window over a list of `total` items keeping
 * `selectedIndex` visible within at most `maxVisible` rows.
 */
export function computeViewportWindow(
  total: number,
  selectedIndex: number,
  maxVisible: number,
): ViewportWindow {
  if (total <= 0) {
    return { start: 0, end: 0, above: 0, below: 0 };
  }
  const safeMax = Math.max(1, maxVisible);
  if (total <= safeMax) {
    return { start: 0, end: total, above: 0, below: 0 };
  }
  const clamped = Math.max(0, Math.min(selectedIndex, total - 1));
  const half = Math.floor(safeMax / 2);
  let start = Math.max(0, clamped - half);
  let end = start + safeMax;
  if (end > total) {
    end = total;
    start = Math.max(0, end - safeMax);
  }
  return {
    start,
    end,
    above: start,
    below: total - end,
  };
}

export function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(index, length - 1));
}
