import { formatDays, formatNumber, formatPct, formatUsd } from "@/lib/format";
import type { AuthorityState } from "@/lib/calc/categories";
import type { Concentration } from "@/lib/calc/concentration";
import type { VolumeConsistency } from "@/lib/calc/volume";

export type FactorNotes = {
  poolAge: string;
  concentration: string;
  volume: string;
  mintAuthority: string;
  freezeAuthority: string;
};

export function poolAgeNote(deepestDays: number | null, newestDays: number | null, poolCount: number): string {
  if (deepestDays == null) return "Pool age is unavailable.";
  if (poolCount <= 1) return `The listed pool was created ${formatDays(deepestDays)} ago.`;
  const newest = newestDays == null ? "The newest pool age is unavailable." : `The newest listed pool was created ${formatDays(newestDays)} ago.`;
  return `The deepest pool was created ${formatDays(deepestDays)} ago. ${newest}`;
}

export function concentrationNote(concentration: Concentration): string {
  if (concentration.pricedPoolCount === 0 || concentration.totalUsd == null || concentration.topShare == null) {
    return "Liquidity concentration is unavailable because pool liquidity figures are missing.";
  }
  const hhi = concentration.hhi == null ? "Unavailable" : formatNumber(concentration.hhi, 3);
  return `${formatNumber(concentration.pricedPoolCount, 0)} pools have a liquidity figure, totalling ${formatUsd(concentration.totalUsd)}. The largest holds ${formatPct(concentration.topShare * 100)}. The Herfindahl index is ${hhi}.`;
}

export function volumeNote(stats: VolumeConsistency): string {
  if (stats.candleCount === 0) return "Volume consistency is unavailable because there are no candles.";
  if (stats.candleCount < 2 || stats.mean == null || stats.median == null) {
    return `There ${stats.candleCount === 1 ? "is" : "are"} ${formatNumber(stats.candleCount, 0)} daily candle${stats.candleCount === 1 ? "" : "s"}, which is too short to describe consistency.`;
  }
  const cv = stats.coefficientOfVariation == null ? "unavailable" : formatNumber(stats.coefficientOfVariation, 2);
  const busiest =
    stats.busiestToMedian == null
      ? "The busiest-to-median ratio is unavailable."
      : `The busiest candle is ${formatNumber(stats.busiestToMedian, 2)} times the median.`;
  return `Across ${formatNumber(stats.candleCount, 0)} daily candles, mean volume is ${formatUsd(stats.mean)} and the median is ${formatUsd(stats.median)}. The coefficient of variation is ${cv}. ${formatNumber(stats.zeroVolumeCandles, 0)} candles had no volume. ${busiest}`;
}

function authorityNote(kind: "Mint" | "Freeze", state: AuthorityState, address: string | null): string {
  if (state === "set") {
    return address
      ? `${kind} authority is still set (${address}).`
      : `${kind} authority is still set. The address was not included.`;
  }
  if (state === "unset") return `${kind} authority is not set.`;
  return `${kind} authority is unavailable.`;
}

export function factorNotes(input: {
  deepestDays: number | null;
  newestDays: number | null;
  poolCount: number;
  concentration: Concentration;
  volume: VolumeConsistency;
  mint: AuthorityState;
  freeze: AuthorityState;
  mintAddress: string | null;
  freezeAddress: string | null;
}): FactorNotes {
  return {
    poolAge: poolAgeNote(input.deepestDays, input.newestDays, input.poolCount),
    concentration: concentrationNote(input.concentration),
    volume: volumeNote(input.volume),
    mintAuthority: authorityNote("Mint", input.mint, input.mintAddress),
    freezeAuthority: authorityNote("Freeze", input.freeze, input.freezeAddress),
  };
}
