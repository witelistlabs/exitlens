export type Category = "low" | "moderate" | "elevated" | "high";

export const CATEGORY_LABEL: Record<Category, string> = {
  low: "Low",
  moderate: "Moderate",
  elevated: "Elevated",
  high: "High",
};

const RANK: Record<Category, number> = {
  low: 0,
  moderate: 1,
  elevated: 2,
  high: 3,
};

export const OVERALL_RULE = [
  "The overall label is the highest category among dimensions that have one.",
  "The order is Low, then Moderate, then Elevated, then High.",
  "Unavailable dimensions stay out of the label.",
  "This is not a weighted score and it is not a recommendation.",
];

export function highestCategory(values: Array<Category | null | undefined>): Category | null {
  let best: Category | null = null;
  for (const value of values) {
    if (!value) continue;
    if (!best || RANK[value] > RANK[best]) best = value;
  }
  return best;
}

export const DEPTH_LOW_USD = 1_000_000;
export const DEPTH_MODERATE_USD = 250_000;
export const DEPTH_ELEVATED_USD = 50_000;

export function liquidityDepthCategory(totalUsd: number | null): Category | null {
  if (totalUsd == null || !Number.isFinite(totalUsd) || totalUsd < 0) return null;
  if (totalUsd >= DEPTH_LOW_USD) return "low";
  if (totalUsd >= DEPTH_MODERATE_USD) return "moderate";
  if (totalUsd >= DEPTH_ELEVATED_USD) return "elevated";
  return "high";
}

export function topShareCategory(share: number | null): Category | null {
  if (share == null || !Number.isFinite(share) || share < 0) return null;
  if (share < 0.4) return "low";
  if (share < 0.6) return "moderate";
  if (share < 0.8) return "elevated";
  return "high";
}

export function poolAgeCategory(days: number | null): Category | null {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  if (days >= 180) return "low";
  if (days >= 30) return "moderate";
  if (days >= 7) return "elevated";
  return "high";
}

export function volumeVariationCategory(input: {
  candleCount: number;
  mean: number | null;
  coefficientOfVariation: number | null;
}): Category | null {
  if (input.candleCount < 5 || input.mean == null) return null;
  if (input.mean === 0) return "high";
  const cv = input.coefficientOfVariation;
  if (cv == null || !Number.isFinite(cv)) return null;
  if (cv < 0.5) return "low";
  if (cv < 1) return "moderate";
  if (cv < 2) return "elevated";
  return "high";
}

export function volatilityCategory(meanAbsoluteReturn: number | null, returnCount: number): Category | null {
  if (meanAbsoluteReturn == null || !Number.isFinite(meanAbsoluteReturn) || returnCount < 5) return null;
  if (meanAbsoluteReturn < 0.03) return "low";
  if (meanAbsoluteReturn < 0.08) return "moderate";
  if (meanAbsoluteReturn < 0.15) return "elevated";
  return "high";
}

export function dataQualityCategory(missingCount: number): Category {
  if (missingCount <= 0) return "low";
  if (missingCount === 1) return "moderate";
  if (missingCount === 2) return "elevated";
  return "high";
}

export function countMissingCore(input: {
  referencePriceUsd: number | null;
  pricedPools: number;
  candleCount: number;
  fdvUsd: number | null;
}): { missing: number; names: string[] } {
  const names: string[] = [];
  if (input.referencePriceUsd == null) names.push("reference price");
  if (input.pricedPools < 1) names.push("pool liquidity");
  if (input.candleCount < 5) names.push("five daily candles");
  if (input.fdvUsd == null) names.push("FDV");
  return { missing: names.length, names };
}

export type AuthorityState = "set" | "unset" | "unknown";

export function controlCategory(mint: AuthorityState, freeze: AuthorityState): Category | null {
  if (mint === "unknown" && freeze === "unknown") return null;
  if ((mint === "unknown" || freeze === "unknown") && mint !== "set" && freeze !== "set") return null;
  const setCount = Number(mint === "set") + Number(freeze === "set");
  if (setCount === 2) return "high";
  if (setCount === 1) return "elevated";
  if (mint === "unset" && freeze === "unset") return "low";
  return null;
}

export function holderCategory(top10Percent: number | null): Category | null {
  if (top10Percent == null || !Number.isFinite(top10Percent) || top10Percent < 0) return null;
  if (top10Percent < 20) return "low";
  if (top10Percent < 40) return "moderate";
  if (top10Percent < 60) return "elevated";
  return "high";
}

export function executionCategory(
  tolerancePercent: number,
  slippagePercent: number | null,
  adverseImpactPercent: number | null,
  quoteAvailable: boolean,
): Category | null {
  if (!quoteAvailable || !Number.isFinite(tolerancePercent) || tolerancePercent < 0) return null;
  const readings = [slippagePercent, adverseImpactPercent].filter(
    (value): value is number => value != null && Number.isFinite(value),
  );
  if (readings.length === 0) return null;
  const worst = Math.max(...readings);
  if (worst <= tolerancePercent * 0.5) return "low";
  if (worst <= tolerancePercent) return "moderate";
  if (worst <= tolerancePercent * 2) return "elevated";
  return "high";
}
