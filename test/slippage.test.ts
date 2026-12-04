import { describe, expect, it } from "vitest";
import {
  adverseImpactPercent,
  buySlippagePercent,
  effectivePriceUsd,
  estimatedFeeUsd,
  fromRawAmount,
  sellSlippagePercent,
  signedImpactPercent,
  toRawAmount,
  tokensForUsd,
} from "@/lib/calc/slippage";
import { buildBuySide, buildSellSide, mapJupiterOrder } from "@/lib/quotes/build";

describe("slippage and impact", () => {
  it("converts human amounts to raw units and back", () => {
    expect(toRawAmount(1.234567, 6)).toBe("1234567");
    expect(toRawAmount(1, 6)).toBe("1000000");
    expect(toRawAmount(0.1, 6)).toBe("100000");
    expect(fromRawAmount("1900000", 6)).toBeCloseTo(1.9);
    expect(tokensForUsd(1000, 2)).toBe(500);
  });

  it("measures sell and buy slippage against a reference price", () => {
    expect(effectivePriceUsd(1.9, 1)).toBeCloseTo(1.9);
    expect(sellSlippagePercent(1.9, 2)).toBeCloseTo(5);
    expect(buySlippagePercent(2.1, 2)).toBeCloseTo(5);
    expect(sellSlippagePercent(2.2, 2)).toBeLessThan(0);
    expect(sellSlippagePercent(1, 0)).toBeNull();
  });

  it("reads Jupiter price impact in percentage points, with the deprecated ratio as fallback", () => {
    expect(signedImpactPercent(-0.1, "-0.5")).toBe(-0.1);
    expect(adverseImpactPercent(-0.1)).toBeCloseTo(0.1);
    expect(adverseImpactPercent(0.2)).toBe(0);
    expect(signedImpactPercent(null, "-0.002")).toBeCloseTo(-0.2);
    expect(adverseImpactPercent(signedImpactPercent(undefined, "-0.002"))).toBeCloseTo(0.2);
    expect(signedImpactPercent(null, "nope")).toBeNull();
  });

  it("estimates a fee from fee basis points without treating it as an extra deduction", () => {
    expect(estimatedFeeUsd(1.9, 10)).toBeCloseTo(0.0019);
    expect(estimatedFeeUsd(null, 10)).toBeNull();
    expect(estimatedFeeUsd(1, -1)).toBeNull();
  });

  it("maps a Jupiter order into sell and buy readings", () => {
    const sell = mapJupiterOrder({
      inAmount: "1000000",
      outAmount: "1900000",
      otherAmountThreshold: "1800000",
      priceImpact: -5,
      feeBps: 10,
      router: "metis",
      transaction: "should-not-matter",
    });
    expect(sell).not.toBeNull();
    const sellSide = buildSellSide(sell!, 6, 2, "2026-12-04T12:00:00.000Z", false);
    expect(sellSide.proceedsUsd).toBeCloseTo(1.9);
    expect(sellSide.effectivePriceUsd).toBeCloseTo(1.9);
    expect(sellSide.slippageVsReferencePercent).toBeCloseTo(5);
    expect(sellSide.adverseImpactPercent).toBeCloseTo(5);
    expect(sellSide.estimatedFeeUsd).toBeCloseTo(0.0019);
    expect(sellSide.minimumOutput).toBeCloseTo(1.8);
    expect(sellSide.dataKind).toBe("live_executable");

    const buy = mapJupiterOrder({
      inAmount: "2000000",
      outAmount: "1000000",
      priceImpactPct: "-0.05",
      feeBps: 2,
      router: "jupiterz",
    });
    const buySide = buildBuySide(buy!, 6, 2, "2026-12-04T12:00:00.000Z", true);
    expect(buySide.effectivePriceUsd).toBeCloseTo(2);
    expect(buySide.slippageVsReferencePercent).toBeCloseTo(0);
    expect(buySide.adverseImpactPercent).toBeCloseTo(5);
    expect(buySide.proceedsUsd).toBeNull();
    expect(buySide.dataKind).toBe("sample");
  });
});
