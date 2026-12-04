import { describe, expect, it } from "vitest";
import { sizePosition } from "@/lib/calc/sizing";

describe("position sizing", () => {
  it("sizes from the risk budget, then caps with the exit liquidity limit", () => {
    const result = sizePosition({
      equityUsd: 10_000,
      riskPercent: 1,
      entryPriceUsd: 2,
      stopPriceUsd: 1.8,
      slippageTolerancePercent: 1,
      executionCostPercent: 0.5,
      exitLimitUsd: 500,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.riskBudgetUsd).toBeCloseTo(100);
    expect(result.stopDistanceUsd).toBeCloseTo(0.2);
    expect(result.friction).toBeCloseTo(0.015);
    expect(result.lossPerTokenUsd).toBeCloseTo(0.227);
    expect(result.priceLossPerTokenUsd + result.exitCostPerTokenUsd).toBeCloseTo(result.lossPerTokenUsd);
    expect(result.maxTokens).toBeCloseTo(100 / 0.227);
    expect(result.maxNotionalUsd).toBeCloseTo((100 / 0.227) * 2);
    expect(result.maxLossUsd).toBeCloseTo(100);
    expect(result.estimatedExitCostUsd).toBeCloseTo((100 / 0.227) * 0.027);
    expect(result.capped).toBe(true);
    expect(result.finalNotionalUsd).toBe(500);
    expect(result.finalTokens).toBe(250);
    expect(result.working.join(" ")).toContain("Maximum defensible position size");
    expect(result.working.join(" ")).toContain("500");
  });

  it("keeps the risk-budget size when the exit limit is wider", () => {
    const result = sizePosition({
      equityUsd: 10_000,
      riskPercent: 1,
      entryPriceUsd: 2,
      stopPriceUsd: 1.8,
      slippageTolerancePercent: 1,
      executionCostPercent: 0.5,
      exitLimitUsd: 5_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.capped).toBe(false);
    expect(result.finalNotionalUsd).toBeCloseTo(result.maxNotionalUsd);
  });

  it("leaves the cap off when the exit limit has not been loaded", () => {
    const result = sizePosition({
      equityUsd: 1_000,
      riskPercent: 2,
      entryPriceUsd: 1,
      stopPriceUsd: 0.9,
      slippageTolerancePercent: 1,
      executionCostPercent: 0,
      exitLimitUsd: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.finalNotionalUsd).toBeCloseTo(result.maxNotionalUsd);
    expect(result.working.some((line) => line.includes("unavailable"))).toBe(true);
  });

  it("rejects a stop that is not below the entry", () => {
    const result = sizePosition({
      equityUsd: 1_000,
      riskPercent: 1,
      entryPriceUsd: 1,
      stopPriceUsd: 1,
      slippageTolerancePercent: 1,
      executionCostPercent: 0,
      exitLimitUsd: null,
    });
    expect(result.ok).toBe(false);
  });
});
