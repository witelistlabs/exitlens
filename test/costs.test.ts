import { describe, expect, it } from "vitest";
import { lossPercentOfEquity, rewardToRisk, ringSegments, sellCostReading, toBps, toleranceUsed } from "@/lib/calc/costs";
import { sizePosition } from "@/lib/calc/sizing";

describe("toBps", () => {
  it("turns percent into basis points", () => {
    expect(toBps(1)).toBe(100);
    expect(toBps(0.42)).toBeCloseTo(42, 10);
    expect(toBps(-0.05)).toBeCloseTo(-5, 10);
  });
  it("keeps missing values missing", () => {
    expect(toBps(null)).toBeNull();
    expect(toBps(Number.NaN)).toBeNull();
  });
});

describe("sellCostReading", () => {
  it("takes the worse of slippage and impact as the binding reading", () => {
    const reading = sellCostReading({ sizeUsd: 1000, proceedsUsd: 993.8, slippagePercent: 0.62, adverseImpactPercent: 0.8, feeBps: 10 });
    expect(reading.slippageBps).toBeCloseTo(62, 10);
    expect(reading.impactBps).toBeCloseTo(80, 10);
    expect(reading.bindingBps).toBeCloseTo(80, 10);
    expect(reading.feeBps).toBe(10);
    expect(reading.shortfallUsd).toBeCloseTo(6.2, 10);
  });
  it("matches size times slippage for the shortfall", () => {
    const sizeUsd = 5000;
    const slippagePercent = 1.37;
    const proceedsUsd = sizeUsd * (1 - slippagePercent / 100);
    const reading = sellCostReading({ sizeUsd, proceedsUsd, slippagePercent, adverseImpactPercent: null, feeBps: null });
    expect(reading.shortfallUsd).toBeCloseTo(sizeUsd * (slippagePercent / 100), 8);
    expect(reading.bindingBps).toBeCloseTo(137, 10);
    expect(reading.feeBps).toBeNull();
  });
  it("shows a negative shortfall when the quote beats the reference", () => {
    const reading = sellCostReading({ sizeUsd: 1000, proceedsUsd: 1002, slippagePercent: -0.2, adverseImpactPercent: 0, feeBps: 0 });
    expect(reading.shortfallUsd).toBeCloseTo(-2, 10);
    expect(reading.bindingBps).toBe(0);
  });
  it("is unavailable without readings", () => {
    const reading = sellCostReading({ sizeUsd: 1000, proceedsUsd: null, slippagePercent: null, adverseImpactPercent: null, feeBps: -1 });
    expect(reading.bindingBps).toBeNull();
    expect(reading.shortfallUsd).toBeNull();
    expect(reading.feeBps).toBeNull();
  });
});

describe("toleranceUsed", () => {
  it("is the share of tolerance, capped at the full ring", () => {
    expect(toleranceUsed(50, 100)).toBe(0.5);
    expect(toleranceUsed(250, 100)).toBe(1);
    expect(toleranceUsed(-10, 100)).toBe(0);
    expect(toleranceUsed(null, 100)).toBeNull();
    expect(toleranceUsed(5, 0)).toBe(1);
  });
});

describe("rewardToRisk", () => {
  it("divides the gain at the take profit by the loss per token at the stop", () => {
    expect(rewardToRisk(1, 1.3, 0.1)).toBeCloseTo(3, 10);
  });
  it("uses the loss per token from the sizing, costs included", () => {
    const sizing = sizePosition({ equityUsd: 10000, riskPercent: 1, entryPriceUsd: 2, stopPriceUsd: 1.8, slippageTolerancePercent: 1, executionCostPercent: 0.5, exitLimitUsd: null });
    if (!sizing.ok) throw new Error(sizing.reason);
    const ratio = rewardToRisk(2, 2.6, sizing.lossPerTokenUsd);
    expect(sizing.lossPerTokenUsd).toBeCloseTo(0.227, 10);
    expect(ratio).toBeCloseTo(0.6 / 0.227, 10);
  });
  it("is unavailable when the take profit is not above the entry", () => {
    expect(rewardToRisk(1, 1, 0.1)).toBeNull();
    expect(rewardToRisk(1, 0.9, 0.1)).toBeNull();
    expect(rewardToRisk(1, Number.NaN, 0.1)).toBeNull();
    expect(rewardToRisk(1, 2, 0)).toBeNull();
  });
});

describe("lossPercentOfEquity", () => {
  it("equals the risk percent when the size is not capped", () => {
    const sizing = sizePosition({ equityUsd: 10000, riskPercent: 1.5, entryPriceUsd: 2, stopPriceUsd: 1.8, slippageTolerancePercent: 1, executionCostPercent: 0.5, exitLimitUsd: null });
    if (!sizing.ok) throw new Error(sizing.reason);
    expect(lossPercentOfEquity(sizing.finalTokens, sizing.lossPerTokenUsd, 10000)).toBeCloseTo(1.5, 10);
  });
  it("falls below the risk percent when the exit limit caps the size", () => {
    const sizing = sizePosition({ equityUsd: 10000, riskPercent: 2, entryPriceUsd: 2, stopPriceUsd: 1.8, slippageTolerancePercent: 1, executionCostPercent: 0.5, exitLimitUsd: 500 });
    if (!sizing.ok) throw new Error(sizing.reason);
    expect(sizing.capped).toBe(true);
    expect(lossPercentOfEquity(sizing.finalTokens, sizing.lossPerTokenUsd, 10000)).toBeCloseTo((250 * 0.227 / 10000) * 100, 10);
  });
  it("is unavailable without equity", () => {
    expect(lossPercentOfEquity(10, 1, 0)).toBeNull();
  });
});

describe("ringSegments", () => {
  it("splits slippage-bound readings into impact, fee and the remaining gap", () => {
    const segments = ringSegments({ slippageBps: 62, impactBps: 40, feeBps: 10, bindingBps: 62 });
    expect(segments).toEqual([
      { id: "impact", bps: 40 },
      { id: "fee", bps: 10 },
      { id: "gap", bps: 12 },
    ]);
    expect(segments.reduce((sum, item) => sum + item.bps, 0)).toBe(62);
  });
  it("shows impact alone when impact is the binding reading", () => {
    expect(ringSegments({ slippageBps: -4, impactBps: 33, feeBps: 10, bindingBps: 33 })).toEqual([{ id: "impact", bps: 33 }]);
  });
  it("caps the fee at what is left of the binding reading", () => {
    expect(ringSegments({ slippageBps: 12, impactBps: 8, feeBps: 10, bindingBps: 12 })).toEqual([
      { id: "impact", bps: 8 },
      { id: "fee", bps: 4 },
    ]);
  });
  it("is empty when there is no positive reading", () => {
    expect(ringSegments({ slippageBps: -2, impactBps: 0, feeBps: 0, bindingBps: 0 })).toEqual([]);
    expect(ringSegments({ slippageBps: null, impactBps: null, feeBps: null, bindingBps: null })).toEqual([]);
  });
});
