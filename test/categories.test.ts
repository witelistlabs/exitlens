import { describe, expect, it } from "vitest";
import {
  controlCategory,
  dataQualityCategory,
  executionCategory,
  highestCategory,
  holderCategory,
  liquidityDepthCategory,
  poolAgeCategory,
  OVERALL_RULE,
} from "@/lib/calc/categories";
import { buildCoreDimensions, buildExecutionDimension } from "@/lib/calc/dimensions";
import { liquidityConcentration } from "@/lib/calc/concentration";
import { volumeConsistency } from "@/lib/calc/volume";
import { ageDays } from "@/lib/calc/age";

describe("category rules", () => {
  it("bands liquidity depth on the documented USD cuts", () => {
    expect(liquidityDepthCategory(1_000_000)).toBe("low");
    expect(liquidityDepthCategory(999_999)).toBe("moderate");
    expect(liquidityDepthCategory(250_000)).toBe("moderate");
    expect(liquidityDepthCategory(50_000)).toBe("elevated");
    expect(liquidityDepthCategory(49_999)).toBe("high");
    expect(liquidityDepthCategory(null)).toBeNull();
  });

  it("bands pool age and holder distribution, and leaves holders empty without a distribution", () => {
    expect(poolAgeCategory(180)).toBe("low");
    expect(poolAgeCategory(179.9)).toBe("moderate");
    expect(poolAgeCategory(30)).toBe("moderate");
    expect(poolAgeCategory(7)).toBe("elevated");
    expect(poolAgeCategory(6.9)).toBe("high");
    expect(holderCategory(19.9)).toBe("low");
    expect(holderCategory(20)).toBe("moderate");
    expect(holderCategory(40)).toBe("elevated");
    expect(holderCategory(60)).toBe("high");
    expect(holderCategory(null)).toBeNull();
  });

  it("reads token control from the two authorities", () => {
    expect(controlCategory("unset", "unset")).toBe("low");
    expect(controlCategory("set", "unset")).toBe("elevated");
    expect(controlCategory("unset", "set")).toBe("elevated");
    expect(controlCategory("set", "set")).toBe("high");
    expect(controlCategory("set", "unknown")).toBe("elevated");
    expect(controlCategory("unset", "unknown")).toBeNull();
    expect(controlCategory("unknown", "unknown")).toBeNull();
  });

  it("bands execution against the user's tolerance", () => {
    expect(executionCategory(1, 0.5, 0.4, true)).toBe("low");
    expect(executionCategory(1, 0.5, 0.8, true)).toBe("moderate");
    expect(executionCategory(1, 1.5, 0.2, true)).toBe("elevated");
    expect(executionCategory(1, 2.1, 0.2, true)).toBe("high");
    expect(executionCategory(1, null, null, true)).toBeNull();
    expect(executionCategory(1, 0.1, 0.1, false)).toBeNull();
  });

  it("takes the highest available category and states that rule", () => {
    expect(highestCategory([null, "low", "elevated", undefined])).toBe("elevated");
    expect(highestCategory([null, null])).toBeNull();
    expect(dataQualityCategory(0)).toBe("low");
    expect(dataQualityCategory(3)).toBe("high");
    expect(OVERALL_RULE[0]).toContain("highest category");
  });

  it("builds dimensions from raw inputs without inventing holder concentration", () => {
    const now = Date.parse("2026-12-04T00:00:00.000Z");
    const concentration = liquidityConcentration([
      { id: "deep", liquidityUsd: 800_000 },
      { id: "mid", liquidityUsd: 200_000 },
    ]);
    const dimensions = buildCoreDimensions({
      concentration,
      deepestDays: ageDays(new Date(now - 10 * 86_400_000).toISOString(), now),
      newestDays: 10,
      oldestDays: 10,
      volume: volumeConsistency([10, 10, 10, 10, 10]),
      meanAbsoluteReturn: 0.02,
      returnCount: 6,
      referencePriceUsd: 1,
      fdvUsd: 1_000_000,
      mint: "unset",
      freeze: "set",
      mintAddress: null,
      freezeAddress: "FreezeAddress",
      authoritySource: "solana_rpc",
      holderCount: 100,
      top10Percent: null,
      holdersUpdatedAt: null,
      observedAt: "2026-12-04T00:00:00.000Z",
    });
    const byId = Object.fromEntries(dimensions.map((dimension) => [dimension.id, dimension]));
    expect(byId.liquidity?.category).toBe("high");
    expect(byId.control?.category).toBe("elevated");
    expect(byId.holders?.category).toBeNull();
    expect(byId.holders?.explanation).toContain("does not estimate");
    expect(byId.volatility?.category).toBe("low");
    expect(byId.activity?.raw.some((line) => line.label === "Deepest pool age")).toBe(true);

    const execution = buildExecutionDimension({
      tolerancePercent: 1,
      slippagePercent: 0.4,
      adverseImpactPercent: 0.2,
      quoteAvailable: true,
      sizeUsd: 1000,
      quotedAt: "2026-12-04T00:00:00.000Z",
      sample: true,
    });
    expect(execution.category).toBe("low");
    expect(execution.dataKind).toBe("sample");
  });
});
