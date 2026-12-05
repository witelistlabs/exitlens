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
