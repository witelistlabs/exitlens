import { describe, expect, it } from "vitest";
import { liquidityConcentration } from "@/lib/calc/concentration";
import { topShareCategory } from "@/lib/calc/categories";

describe("liquidity concentration", () => {
  it("splits listed liquidity across pools and computes the Herfindahl index", () => {
    const result = liquidityConcentration([
      { id: "a", liquidityUsd: 800_000 },
      { id: "b", liquidityUsd: 150_000 },
      { id: "c", liquidityUsd: 50_000 },
    ]);
    expect(result.totalUsd).toBe(1_000_000);
    expect(result.shares.map((share) => share.share)).toEqual([0.8, 0.15, 0.05]);
    expect(result.topShare).toBeCloseTo(0.8);
    expect(result.hhi).toBeCloseTo(0.665);
    expect(topShareCategory(result.topShare)).toBe("high");
  });

  it("leaves shares empty of a total when every pool is missing liquidity", () => {
    const result = liquidityConcentration([
      { id: "a", liquidityUsd: null },
      { id: "b", liquidityUsd: Number.NaN },
    ]);
    expect(result.totalUsd).toBeNull();
    expect(result.topShare).toBeNull();
    expect(result.hhi).toBeNull();
    expect(result.shares.every((share) => share.share == null)).toBe(true);
  });

  it("ignores a missing pool when the others have figures", () => {
    const result = liquidityConcentration([
      { id: "a", liquidityUsd: 75 },
      { id: "b", liquidityUsd: null },
      { id: "c", liquidityUsd: 25 },
    ]);
    expect(result.pricedPoolCount).toBe(2);
    expect(result.totalUsd).toBe(100);
    expect(result.shares[1]?.share).toBeNull();
    expect(result.topShare).toBeCloseTo(0.75);
  });
});
