import { describe, expect, it } from "vitest";
import { pastTolerance } from "@/lib/calc/tolerance";
import { ladderFromRungs, pendingRungs, quoteKey, settleRung, settledExitRungs, type QuoteParams, type RungState } from "@/lib/quotes/rungs";
import type { QuoteRung } from "@/lib/types";

const PARAMS: QuoteParams = {
  mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  decimals: 5,
  sizeUsd: 1000,
  referencePriceUsd: 0.00000189,
  slippageBps: 100,
  referenceKind: "indicative_coingecko",
};

function done(multiple: number, slippage: number, at = "2026-12-04T22:00:00.000Z"): RungState {
  const sell = {
    dataKind: "live_executable" as const,
    fetchedAt: at,
    inputAmount: 1,
    outputAmount: 1,
    proceedsUsd: 1000 * multiple * (1 - slippage / 100),
    effectivePriceUsd: 1,
    slippageVsReferencePercent: slippage,
    signedImpactPercent: -slippage,
    adverseImpactPercent: slippage,
    feeBps: 2,
    estimatedFeeUsd: 0.2,
    minimumOutput: 1,
    router: "test",
  };
  const rung: QuoteRung = { multiple, sizeUsd: 1000 * multiple, sell, buy: null, sellError: null, buyError: null };
  return { status: "done", multiple, sizeUsd: 1000 * multiple, rung, fetchedAt: at, demo: false, assumption: "assumption" };
}

const isPast = (tolerance: number) => (rung: { slippagePercent: number | null; adverseImpactPercent: number | null }) =>
  pastTolerance(rung.slippagePercent, rung.adverseImpactPercent, tolerance);

describe("shared quote rungs", () => {
  it("keys quotes by mint and size", () => {
    expect(quoteKey(PARAMS)).not.toBe(quoteKey({ ...PARAMS, sizeUsd: 2000 }));
    expect(quoteKey(PARAMS)).not.toBe(quoteKey({ ...PARAMS, mint: "So11111111111111111111111111111111111111112" }));
    expect(quoteKey(PARAMS)).toBe(quoteKey({ ...PARAMS }));
  });

  it("starts every rung pending and fills them in as they arrive, in any order", () => {
    let rungs = pendingRungs(1000);
    expect(rungs.map((rung) => [rung.multiple, rung.status])).toEqual([[1, "pending"], [2, "pending"], [5, "pending"], [10, "pending"]]);
    expect(ladderFromRungs(PARAMS, rungs)).toBeNull();
    rungs = settleRung(rungs, done(5, 0.5, "2026-12-04T22:00:02.000Z"));
    rungs = settleRung(rungs, done(1, 0.4, "2026-12-04T22:00:01.000Z"));
    const ladder = ladderFromRungs(PARAMS, rungs);
    expect(ladder?.rungs.map((rung) => rung.multiple)).toEqual([1, 5]);
    expect(ladder?.fetchedAt).toBe("2026-12-04T22:00:01.000Z");
    expect(ladder?.mint).toBe(PARAMS.mint);
  });

  it("carries a failed rung as an unavailable sell with its error", () => {
    const rungs = settleRung(pendingRungs(1000), { status: "error", multiple: 2, sizeUsd: 2000, error: "Jupiter rate limit reached." });
    const ladder = ladderFromRungs(PARAMS, rungs);
    expect(ladder?.rungs[0]).toMatchObject({ multiple: 2, sell: null, sellError: "Jupiter rate limit reached." });
  });

  it("only settles the exit limit once no pending rung can change it", () => {
    let rungs = pendingRungs(1000);
    expect(settledExitRungs(rungs, isPast(1))).toBeNull();
    rungs = settleRung(rungs, done(1, 0.4));
    expect(settledExitRungs(rungs, isPast(1))).toBeNull();
    rungs = settleRung(rungs, done(2, 1.5));
    expect(settledExitRungs(rungs, isPast(1))?.map((rung) => rung.multiple)).toEqual([1, 2]);
  });
});
