import {
  CATEGORY_LABEL,
  controlCategory,
  countMissingCore,
  dataQualityCategory,
  executionCategory,
  highestCategory,
  holderCategory,
  liquidityDepthCategory,
  poolAgeCategory,
  topShareCategory,
  volatilityCategory,
  volumeVariationCategory,
  type AuthorityState,
  type Category,
} from "@/lib/calc/categories";
import type { Concentration } from "@/lib/calc/concentration";
import type { VolumeConsistency } from "@/lib/calc/volume";
import { formatDays, formatNumber, formatPct, formatUsd } from "@/lib/format";

export type DataKind =
  | "observed"
  | "indicative"
  | "estimated"
  | "simulated"
  | "historical"
  | "live_executable"
  | "sample"
  | "unavailable";

export type RawLine = { label: string; value: string };

export type Dimension = {
  id: "liquidity" | "execution" | "volatility" | "control" | "activity" | "holders";
  title: string;
  category: Category | null;
  supporting: string;
  explanation: string;
  raw: RawLine[];
  rule: string[];
  observedAt: string | null;
  dataKind: DataKind;
};

const DEPTH_RULE = [
  "Depth uses the sum of listed pool liquidity in USD.",
  "Low at or above 1,000,000 USD.",
  "Moderate at or above 250,000 USD and below 1,000,000 USD.",
  "Elevated at or above 50,000 USD and below 250,000 USD.",
  "High below 50,000 USD.",
];

const SHARE_RULE = [
  "Concentration uses the largest pool's share of listed liquidity.",
  "Share = pool liquidity divided by the sum of pools that have a liquidity figure.",
  "Low below 40%. Moderate below 60%. Elevated below 80%. High at 80% or more.",
  "The Herfindahl index is the sum of squared shares. It is 1 when one pool holds all listed liquidity.",
  "The liquidity dimension takes the higher category of depth and concentration.",
];

const AGE_RULE = [
  "Pool age uses the deepest pool, measured in days from pool_created_at.",
  "Low at 180 days or more. Moderate at 30 days or more. Elevated at 7 days or more. High below 7 days.",
];

const VOLUME_RULE = [
  "Volume consistency uses daily candle volume from the deepest pool.",
  "The coefficient of variation is the population standard deviation divided by the mean. The divisor is the candle count.",
  "At least 5 candles are required.",
  "Low below 0.5. Moderate below 1. Elevated below 2. High at 2 or more.",
  "A mean of zero is High.",
];

const VOLATILITY_RULE = [
  "Volatility is the mean absolute close-to-close return on daily candles, in time order.",
  "Return = absolute value of (close minus previous close) divided by the previous close.",
  "At least 5 returns are required.",
  "Low below 3%. Moderate below 8%. Elevated below 15%. High at 15% or more.",
];

const QUALITY_RULE = [
  "Data quality counts missing core fields: reference price, pool liquidity, five daily candles, and an FDV from either source.",
  "Low when none are missing. Moderate when one is missing. Elevated when two are missing. High when three or more are missing.",
  "Market activity takes the higher category of pool age, volume consistency, and data quality.",
];

const CONTROL_RULE = [
  "Token control reads mint authority and freeze authority.",
  "Low when both are unset. Elevated when one is set. High when both are set.",
  "Unavailable when neither can be read, or when one is unset and the other cannot be read.",
  "A set authority with the other unread is Elevated.",
];

const HOLDER_RULE = [
  "Holder concentration uses top_10 from CoinGecko holder distribution, in percentage points.",
  "Low below 20. Moderate below 40. Elevated below 60. High at 60 or more.",
  "Holder count is shown as a raw value and does not set the category.",
  "If the distribution is missing, the category is unavailable. ExitLens does not estimate it.",
];

const EXECUTION_RULE = [
  "Execution uses the 1x sell quote.",
  "The reading is the worse of slippage versus the reference price and adverse Jupiter price impact.",
  "Jupiter price impact is in percentage points. A negative figure is adverse. Adverse impact is the positive magnitude of a negative price impact.",
  "Low at or below half the slippage tolerance. Moderate at or below the tolerance. Elevated at or below twice the tolerance. High above that.",
  "A missing quote leaves this dimension unavailable.",
];

function categoryWord(category: Category | null): string {
  return category ? CATEGORY_LABEL[category] : "Unavailable";
}

export function buildCoreDimensions(input: {
  concentration: Concentration;
  deepestDays: number | null;
  newestDays: number | null;
  oldestDays: number | null;
  volume: VolumeConsistency;
  meanAbsoluteReturn: number | null;
  returnCount: number;
  referencePriceUsd: number | null;
  fdvUsd: number | null;
  mint: AuthorityState;
  freeze: AuthorityState;
  mintAddress: string | null;
  freezeAddress: string | null;
  authoritySource: string | null;
  holderCount: number | null;
  top10Percent: number | null;
  holdersUpdatedAt: string | null;
  observedAt: string;
  sample?: boolean;
}): Dimension[] {
  const sample = input.sample === true;
  const recorded = (kind: "observed" | "historical"): DataKind => (sample ? "sample" : kind);
  const depth = liquidityDepthCategory(input.concentration.totalUsd);
  const share = topShareCategory(input.concentration.topShare);
  const liquidityCategory = highestCategory([depth, share]);
  const liquidityExplanation =
    liquidityCategory == null
      ? "Listed pool liquidity is unavailable."
      : share != null && (depth == null || share === liquidityCategory)
        ? `The largest pool holds ${formatPct((input.concentration.topShare ?? 0) * 100)} of listed liquidity.`
        : `Listed pool liquidity is ${formatUsd(input.concentration.totalUsd)}.`;

  const age = poolAgeCategory(input.deepestDays);
  const variation = volumeVariationCategory(input.volume);
  const missing = countMissingCore({
    referencePriceUsd: input.referencePriceUsd,
    pricedPools: input.concentration.pricedPoolCount,
    candleCount: input.volume.candleCount,
    fdvUsd: input.fdvUsd,
  });
  const quality = dataQualityCategory(missing.missing);
  const activity = highestCategory([age, variation, quality]);
  const activityExplanation = `Pool age is ${categoryWord(age)}, volume consistency is ${categoryWord(variation)}, and data quality is ${categoryWord(quality)}.`;

  const volatility = volatilityCategory(input.meanAbsoluteReturn, input.returnCount);
  const control = controlCategory(input.mint, input.freeze);
  const holders = holderCategory(input.top10Percent);

  const liquidity: Dimension = {
    id: "liquidity",
    title: "Liquidity",
    category: liquidityCategory,
    supporting: `Listed liquidity ${formatUsd(input.concentration.totalUsd)}. Largest pool ${input.concentration.topShare == null ? "unavailable" : formatPct(input.concentration.topShare * 100)}.`,
    explanation: liquidityExplanation,
    raw: [
      { label: "Pools with liquidity", value: formatNumber(input.concentration.pricedPoolCount, 0) },
      { label: "Listed liquidity", value: formatUsd(input.concentration.totalUsd) },
      { label: "Largest pool share", value: input.concentration.topShare == null ? "Unavailable" : formatPct(input.concentration.topShare * 100) },
      { label: "Herfindahl index", value: input.concentration.hhi == null ? "Unavailable" : formatNumber(input.concentration.hhi, 3) },
      { label: "Depth category", value: categoryWord(depth) },
      { label: "Concentration category", value: categoryWord(share) },
    ],
    rule: [...DEPTH_RULE, ...SHARE_RULE],
    observedAt: input.observedAt,
    dataKind: recorded("observed"),
  };

  const volatilityDimension: Dimension = {
    id: "volatility",
    title: "Volatility",
    category: volatility,
    supporting:
      input.meanAbsoluteReturn == null
        ? "Mean absolute daily return is unavailable."
        : `Mean absolute daily return ${formatPct(input.meanAbsoluteReturn * 100)} over ${formatNumber(input.returnCount, 0)} returns.`,
    explanation:
      volatility == null
        ? "There are fewer than 5 close-to-close returns, so this dimension stays unavailable."
        : `The mean absolute daily move is ${formatPct((input.meanAbsoluteReturn ?? 0) * 100)}.`,
    raw: [
      { label: "Mean absolute return", value: input.meanAbsoluteReturn == null ? "Unavailable" : formatPct(input.meanAbsoluteReturn * 100) },
      { label: "Return count", value: formatNumber(input.returnCount, 0) },
    ],
    rule: VOLATILITY_RULE,
    observedAt: input.observedAt,
    dataKind: recorded("historical"),
  };

  const controlDimension: Dimension = {
    id: "control",
    title: "Token control",
    category: control,
    supporting: `Mint authority ${input.mint}. Freeze authority ${input.freeze}.`,
    explanation:
      control == null
        ? "Authority state is incomplete, so this dimension stays unavailable."
        : input.mint === "unset" && input.freeze === "unset"
          ? "Mint authority and freeze authority are both unset."
          : "At least one authority is still set.",
    raw: [
      { label: "Mint authority", value: input.mint === "set" ? input.mintAddress ?? "Set" : input.mint === "unset" ? "Unset" : "Unavailable" },
      { label: "Freeze authority", value: input.freeze === "set" ? input.freezeAddress ?? "Set" : input.freeze === "unset" ? "Unset" : "Unavailable" },
      { label: "Source", value: input.authoritySource ?? "Unavailable" },
    ],
    rule: CONTROL_RULE,
    observedAt: input.observedAt,
    dataKind: input.mint === "unknown" && input.freeze === "unknown" ? "unavailable" : recorded("observed"),
  };

  const activityDimension: Dimension = {
    id: "activity",
    title: "Market activity and data quality",
    category: activity,
    supporting: `Deepest pool age ${formatDays(input.deepestDays)}. Volume CV ${input.volume.coefficientOfVariation == null ? "unavailable" : formatNumber(input.volume.coefficientOfVariation, 2)}. Missing core fields ${formatNumber(missing.missing, 0)}.`,
    explanation: activityExplanation,
    raw: [
      { label: "Deepest pool age", value: formatDays(input.deepestDays) },
      { label: "Newest pool age", value: formatDays(input.newestDays) },
      { label: "Oldest pool age", value: formatDays(input.oldestDays) },
      { label: "Volume mean", value: formatUsd(input.volume.mean) },
      { label: "Volume median", value: formatUsd(input.volume.median) },
      { label: "Coefficient of variation", value: input.volume.coefficientOfVariation == null ? "Unavailable" : formatNumber(input.volume.coefficientOfVariation, 2) },
      { label: "Zero-volume candles", value: formatNumber(input.volume.zeroVolumeCandles, 0) },
      { label: "Busiest candle versus median", value: input.volume.busiestToMedian == null ? "Unavailable" : `${formatNumber(input.volume.busiestToMedian, 2)} times` },
      { label: "Missing core fields", value: missing.names.length ? missing.names.join(", ") : "None" },
    ],
    rule: [...AGE_RULE, ...VOLUME_RULE, ...QUALITY_RULE],
    observedAt: input.observedAt,
    dataKind: recorded("observed"),
  };

  const holderDimension: Dimension = {
    id: "holders",
    title: "Holder concentration",
    category: holders,
    supporting:
      input.top10Percent == null
        ? "Top 10 holder share is unavailable."
        : `Top 10 holders ${formatPct(input.top10Percent)}.`,
    explanation:
      holders == null
        ? sample
          ? "The recorded sample has no holder distribution, so this is unavailable. ExitLens does not estimate it."
          : "CoinGecko did not return a holder distribution, so this is unavailable. ExitLens does not estimate it from holder count."
        : `The top 10 holder share is ${formatPct(input.top10Percent ?? 0)}.`,
    raw: [
      { label: "Top 10 share", value: input.top10Percent == null ? "Unavailable" : formatPct(input.top10Percent) },
      { label: "Holder count", value: formatNumber(input.holderCount, 0) },
    ],
    rule: HOLDER_RULE,
    observedAt: input.holdersUpdatedAt ?? input.observedAt,
    dataKind: input.top10Percent == null ? "unavailable" : recorded("observed"),
  };

  return [liquidity, volatilityDimension, controlDimension, activityDimension, holderDimension];
}

export function buildExecutionDimension(input: {
  tolerancePercent: number;
  slippagePercent: number | null;
  adverseImpactPercent: number | null;
  quoteAvailable: boolean;
  sizeUsd: number;
  quotedAt: string | null;
  sample: boolean;
}): Dimension {
  const category = executionCategory(
    input.tolerancePercent,
    input.slippagePercent,
    input.adverseImpactPercent,
    input.quoteAvailable,
  );
  return {
    id: "execution",
    title: "Execution",
    category,
    supporting: input.quoteAvailable
      ? `1x sell size ${formatUsd(input.sizeUsd)}. Slippage versus reference ${formatPct(input.slippagePercent)}. Adverse price impact ${formatPct(input.adverseImpactPercent)}.`
      : "No 1x sell quote is loaded.",
    explanation: input.quoteAvailable
      ? `The worse of those two readings is ${categoryWord(category)} against a ${formatPct(input.tolerancePercent)} slippage tolerance.`
      : "The 1x sell quote did not return, so this dimension is unavailable.",
    raw: [
      { label: "Position size", value: formatUsd(input.sizeUsd) },
      { label: "Slippage versus reference", value: formatPct(input.slippagePercent) },
      { label: "Adverse price impact", value: formatPct(input.adverseImpactPercent) },
      { label: "Slippage tolerance", value: formatPct(input.tolerancePercent) },
    ],
    rule: EXECUTION_RULE,
    observedAt: input.quotedAt,
    dataKind: input.quoteAvailable ? (input.sample ? "sample" : "live_executable") : "unavailable",
  };
}
