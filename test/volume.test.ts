import { describe, expect, it } from "vitest";
import { volumeVariationCategory } from "@/lib/calc/categories";
import { volumeConsistency } from "@/lib/calc/volume";

describe("volume consistency", () => {
  it("uses the population coefficient of variation", () => {
    const stats = volumeConsistency([1, 2, 3, 4, 5]);
    expect(stats.candleCount).toBe(5);
    expect(stats.mean).toBe(3);
    expect(stats.median).toBe(3);
    expect(stats.stdev).toBeCloseTo(Math.sqrt(2));
    expect(stats.coefficientOfVariation).toBeCloseTo(Math.sqrt(2) / 3);
    expect(stats.zeroVolumeCandles).toBe(0);
    expect(stats.busiestToMedian).toBeCloseTo(5 / 3);
    expect(volumeVariationCategory(stats)).toBe("low");
  });

  it("treats an all-zero series as high once there are enough candles", () => {
    const stats = volumeConsistency([0, 0, 0, 0, 0]);
    expect(stats.mean).toBe(0);
    expect(stats.coefficientOfVariation).toBeNull();
    expect(stats.zeroVolumeCandles).toBe(5);
    expect(volumeVariationCategory(stats)).toBe("high");
  });

  it("stays unavailable below five candles", () => {
    const stats = volumeConsistency([10, 12, 0]);
    expect(stats.median).toBe(10);
    expect(volumeVariationCategory(stats)).toBeNull();
  });

  it("uses the average of the two middle values for an even count", () => {
    const stats = volumeConsistency([4, 1, 3, 2]);
    expect(stats.median).toBe(2.5);
  });
});
