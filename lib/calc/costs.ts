/**
 * Display figures derived from values the app already has. Nothing here changes a quote,
 * the exit limit or the sizing. Each function only re-expresses an existing number.
 */

/** Percent to basis points. 1% is 100 bps. */
export function toBps(percent: number | null | undefined): number | null {
  if (percent == null || !Number.isFinite(percent)) return null;
  return percent * 100;
}

export type SellCostReading = {
  /** Slippage of the quoted sell price against the reference price, in bps. Negative is better than the reference. */
  slippageBps: number | null;
  /** Adverse price impact reported by Jupiter, in bps. */
  impactBps: number | null;
  /** Fee reported on the quote, in bps. */
  feeBps: number | null;
  /** The worse of slippage and impact, the reading tolerance is checked against, in bps. */
  bindingBps: number | null;
  /** The size at the reference price minus the quoted proceeds, in USD. */
  shortfallUsd: number | null;
};

export function sellCostReading(input: {
  sizeUsd: number;
  proceedsUsd: number | null | undefined;
  slippagePercent: number | null | undefined;
  adverseImpactPercent: number | null | undefined;
  feeBps: number | null | undefined;
}): SellCostReading {
  const slippageBps = toBps(input.slippagePercent);
  const impactBps = toBps(input.adverseImpactPercent);
  const binding = [slippageBps, impactBps].filter((value): value is number => value != null);
  const feeBps = input.feeBps != null && Number.isFinite(input.feeBps) && input.feeBps >= 0 ? input.feeBps : null;
  const shortfallUsd =
    input.proceedsUsd != null && Number.isFinite(input.proceedsUsd) && Number.isFinite(input.sizeUsd) && input.sizeUsd > 0
      ? input.sizeUsd - input.proceedsUsd
      : null;
  return {
    slippageBps,
    impactBps,
    feeBps,
    bindingBps: binding.length ? Math.max(...binding) : null,
    shortfallUsd,
  };
}

/** How much of the tolerance a reading uses, from 0 to 1, capped at 1. */
export function toleranceUsed(bindingBps: number | null, toleranceBps: number): number | null {
  if (bindingBps == null || !Number.isFinite(bindingBps)) return null;
  if (!(toleranceBps > 0)) return bindingBps > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, bindingBps / toleranceBps));
}

/**
 * Reward to risk for a long spot plan: the gain per token at the take profit divided by
 * the loss per token at the stop. The loss already includes exit costs at the stop.
 */
export function rewardToRisk(entryPriceUsd: number, takeProfitUsd: number, lossPerTokenUsd: number): number | null {
  if (![entryPriceUsd, takeProfitUsd, lossPerTokenUsd].every(Number.isFinite)) return null;
  if (!(entryPriceUsd > 0) || !(lossPerTokenUsd > 0) || !(takeProfitUsd > entryPriceUsd)) return null;
  return (takeProfitUsd - entryPriceUsd) / lossPerTokenUsd;
}

/** The loss at the stop for the final size, as a percent of equity. */
export function lossPercentOfEquity(finalTokens: number, lossPerTokenUsd: number, equityUsd: number): number | null {
  if (![finalTokens, lossPerTokenUsd, equityUsd].every(Number.isFinite) || !(equityUsd > 0) || finalTokens < 0) return null;
  return ((finalTokens * lossPerTokenUsd) / equityUsd) * 100;
}

export type RingSegment = { id: "impact" | "fee" | "gap"; bps: number };

/**
 * Splits the binding reading into ring segments that add up to it exactly: Jupiter price
 * impact first, then the quoted fee, then the rest of the gap to the reference price.
 * When impact is the binding reading, the ring is impact alone. Nothing is added on top.
 */
export function ringSegments(reading: Pick<SellCostReading, "slippageBps" | "impactBps" | "feeBps" | "bindingBps">): RingSegment[] {
  const total = reading.bindingBps;
  if (total == null || !(total > 0)) return [];
  const impact = Math.min(Math.max(reading.impactBps ?? 0, 0), total);
  const rest = total - impact;
  const fee = Math.min(Math.max(reading.feeBps ?? 0, 0), rest);
  const gap = rest - fee;
  const segments: RingSegment[] = [];
  if (impact > 0) segments.push({ id: "impact", bps: impact });
  if (fee > 0) segments.push({ id: "fee", bps: fee });
  if (gap > 0) segments.push({ id: "gap", bps: gap });
  return segments;
}
