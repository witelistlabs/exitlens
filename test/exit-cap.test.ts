import { describe, expect, it } from "vitest";
import { exitLiquidityLimit } from "@/lib/calc/exit-cap";
import { pastTolerance } from "@/lib/calc/tolerance";
import { sampleAdverseImpactPercent } from "@/lib/demo/curve";

describe("exit size cap", () => {
  it("flags a rung when slippage or adverse impact is past tolerance", () => {
    expect(pastTolerance(1, 0.2, 1)).toBe(false);
    expect(pastTolerance(1.01, 0.2, 1)).toBe(true);
    expect(pastTolerance(0.2, 1.5, 1)).toBe(true);
    expect(pastTolerance(-2, 0.4, 1)).toBe(false);
  });

  it("caps at the largest quoted size still inside tolerance", () => {
    const limit = exitLiquidityLimit(
      [
        { multiple: 1, sizeUsd: 1000, available: true, slippagePercent: 0.4, adverseImpactPercent: 0.3 },
        { multiple: 2, sizeUsd: 2000, available: true, slippagePercent: 0.8, adverseImpactPercent: 0.7 },
        { multiple: 5, sizeUsd: 5000, available: true, slippagePercent: 2.4, adverseImpactPercent: 2.2 },
        { multiple: 10, sizeUsd: 10000, available: true, slippagePercent: 5, adverseImpactPercent: 4.8 },
      ],
      1,
    );
    expect(limit.limitUsd).toBe(2000);
    expect(limit.firstPastMultiple).toBe(5);
    expect(limit.stoppedForMissingQuote).toBe(false);
  });

  it("returns zero when the smallest size is already past tolerance", () => {
    const limit = exitLiquidityLimit(
      [{ multiple: 1, sizeUsd: 1000, available: true, slippagePercent: 3, adverseImpactPercent: 1 }],
      1,
    );
    expect(limit.limitUsd).toBe(0);
    expect(limit.firstPastMultiple).toBe(1);
  });

  it("stops at the last inside size when a later quote is missing", () => {
    const limit = exitLiquidityLimit(
      [
        { multiple: 1, sizeUsd: 1000, available: true, slippagePercent: 0.2, adverseImpactPercent: 0.2 },
        { multiple: 2, sizeUsd: 2000, available: false, slippagePercent: null, adverseImpactPercent: null },
        { multiple: 5, sizeUsd: 5000, available: true, slippagePercent: 0.2, adverseImpactPercent: 0.2 },
      ],
      1,
    );
    expect(limit.limitUsd).toBe(1000);
    expect(limit.stoppedForMissingQuote).toBe(true);
    expect(limit.firstPastMultiple).toBeNull();
  });

  it("walks the recorded sample curve in size order", () => {
    const sizes = [1000, 2000, 5000, 10000];
    const impacts = sizes.map((size) => sampleAdverseImpactPercent(size, "sell"));
    expect(impacts[0]).toBeLessThan(impacts[1]!);
    expect(impacts[1]).toBeLessThan(impacts[2]!);
    expect(impacts[2]).toBeLessThan(impacts[3]!);
    const limit = exitLiquidityLimit(
      sizes.map((size, index) => ({
        multiple: [1, 2, 5, 10][index]!,
        sizeUsd: size,
        available: true,
        slippagePercent: impacts[index]!,
        adverseImpactPercent: impacts[index]!,
      })),
      1,
    );
    expect(limit.firstPastMultiple).toBe(5);
    expect(limit.limitUsd).toBe(2000);
  });
});
