/**
 * The one-click comparison: a deep, heavily traded token against a real token with thin
 * liquidity, sold at the same size, so the difference in exit cost is plain.
 *
 * Star Atlas (ATLAS) is the thin side. It is a long-running Solana game token, listed on
 * CoinGecko, whose DEX liquidity has thinned to roughly US$120,000 across all pools. A
 * US$1,000 sell typically quotes several percent of price impact, against well under one
 * percent for Bonk. Liquidity changes, so the page always shows the live readings, not
 * these notes.
 */
export const COMPARE_DEEP = {
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  label: "Deep liquidity",
} as const;

export const COMPARE_THIN = {
  mint: "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx",
  label: "Thin liquidity",
} as const;

/** The size both sides are sold at unless the session size is different. */
export const COMPARE_DEFAULT_USD = 1_000;

/**
 * How many times the thin side's binding cost is of the deep side's. Null when either is
 * missing, or when the deep side's cost is too close to zero for a ratio to mean anything.
 */
export function costMultiple(deepBps: number | null, thinBps: number | null): number | null {
  if (deepBps == null || thinBps == null || !Number.isFinite(deepBps) || !Number.isFinite(thinBps)) return null;
  if (deepBps < 1 || thinBps <= deepBps) return null;
  return thinBps / deepBps;
}

export type CompareSide = { symbol: string; bps: number; past: boolean };

/** Below this gap in bps, two readings are treated as a near-tie. */
const TIE_GAP_BPS = 5;
/** Below this ratio, with both sides inside or both past, the readings are a near-tie. */
const TIE_RATIO = 1.25;
/** A multiple is only quoted when the cheaper side is at least this many bps. */
const MIN_RATIO_BASE_BPS = 1;

function bpsText(value: number): string {
  const rounded = Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return `${Object.is(rounded, -0) ? 0 : rounded.toLocaleString("en-GB", { maximumFractionDigits: 1 })} bps`;
}

function timesText(multiple: number): string {
  return multiple >= 10 ? Math.round(multiple).toLocaleString("en-GB") : (Math.round(multiple * 10) / 10).toLocaleString("en-GB");
}

/**
 * The comparison headline once both quotes are in. It always names both costs. A multiple
 * is added only when the cheaper side is far enough from zero for it to be stable. The
 * near-tie wording is kept for readings that really are close and on the same side of the
 * tolerance.
 */
export function compareHeadline(a: CompareSide, b: CompareSide, sizeText: string, toleranceText: string): string {
  const [high, low] = a.bps >= b.bps ? [a, b] : [b, a];
  const gap = high.bps - low.bps;
  const sameSide = high.past === low.past;
  const ratio = low.bps >= MIN_RATIO_BASE_BPS ? high.bps / low.bps : null;
  if (sameSide && (gap < TIE_GAP_BPS || (ratio != null && ratio < TIE_RATIO))) {
    return `Both quotes are in, and the costs are close: ${a.symbol} ${bpsText(a.bps)} and ${b.symbol} ${bpsText(b.bps)}. A multiple would be misleading here.`;
  }
  const first =
    ratio != null && ratio >= TIE_RATIO
      ? `Selling ${sizeText} of ${high.symbol} costs ${bpsText(high.bps)}, ${timesText(ratio)} times the ${bpsText(low.bps)} for ${low.symbol}.`
      : `Selling ${sizeText} of ${high.symbol} costs ${bpsText(high.bps)}, against ${bpsText(low.bps)} for ${low.symbol}.`;
  const second =
    high.past && !low.past
      ? ` ${high.symbol} is past your ${toleranceText} tolerance; ${low.symbol} is inside it.`
      : high.past && low.past
        ? ` Both are past your ${toleranceText} tolerance.`
        : "";
  return first + second;
}
