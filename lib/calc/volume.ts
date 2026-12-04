export type VolumeConsistency = {
  candleCount: number;
  mean: number | null;
  median: number | null;
  stdev: number | null;
  coefficientOfVariation: number | null;
  zeroVolumeCandles: number;
  busiestToMedian: number | null;
};

function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function volumeConsistency(volumes: number[]): VolumeConsistency {
  const clean = volumes.filter((volume) => Number.isFinite(volume) && volume >= 0);
  if (clean.length === 0) {
    return {
      candleCount: 0,
      mean: null,
      median: null,
      stdev: null,
      coefficientOfVariation: null,
      zeroVolumeCandles: 0,
      busiestToMedian: null,
    };
  }
  const mean = clean.reduce((sum, volume) => sum + volume, 0) / clean.length;
  const variance = clean.reduce((sum, volume) => sum + (volume - mean) ** 2, 0) / clean.length;
  const stdev = Math.sqrt(variance);
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = median(sorted);
  const busiest = sorted[sorted.length - 1];
  return {
    candleCount: clean.length,
    mean,
    median: mid,
    stdev,
    coefficientOfVariation: mean === 0 ? null : stdev / mean,
    zeroVolumeCandles: clean.filter((volume) => volume === 0).length,
    busiestToMedian: mid != null && mid > 0 ? busiest / mid : null,
  };
}
