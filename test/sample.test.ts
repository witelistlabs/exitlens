import { describe, expect, it } from "vitest";
import { mapOhlcv, mapPools } from "@/lib/coingecko/map";
import { SAMPLE_MINT, sampleLadder, sampleToken } from "@/lib/demo/sample";

describe("recorded sample and response mapping", () => {
  it("runs the sample token through the same dimension rules", () => {
    const token = sampleToken(Date.parse("2026-12-04T00:00:00.000Z"));
    expect(token.mint).toBe(SAMPLE_MINT);
    expect(token.demo).toBe(true);
    expect(token.concentration.topShare).toBeCloseTo(0.8);
    expect(token.concentration.hhi).toBeCloseTo(0.665);
    expect(token.dimensions.find((dimension) => dimension.id === "liquidity")?.category).toBe("high");
    expect(token.dimensions.find((dimension) => dimension.id === "holders")?.category).toBe("moderate");
    expect(token.dimensions.find((dimension) => dimension.id === "control")?.category).toBe("low");
    expect(token.referenceSource).toBe("recorded_sample");
    expect(token.dimensions.every((dimension) => dimension.dataKind === "sample")).toBe(true);
    const ladder = sampleLadder({
      mint: token.mint,
      decimals: 6,
      sizeUsd: 1000,
      referencePriceUsd: 1,
      slippageBps: 100,
      referenceKind: "indicative_coingecko",
    });
    expect(ladder.rungs.map((rung) => rung.multiple)).toEqual([1, 2, 5, 10]);
    expect(ladder.rungs[0]?.sell?.proceedsUsd).toBeLessThan(1000);
    expect(ladder.rungs[0]?.buy?.outputAmount).toBeLessThan(1000);
    expect(ladder.rungs[3]?.sell?.adverseImpactPercent).toBeGreaterThan(ladder.rungs[0]?.sell?.adverseImpactPercent ?? 0);
  });

  it("maps pool and OHLCV payloads and skips incomplete candles", () => {
    const pools = mapPools({
      data: [
        {
          id: "solana_pool",
          type: "pool",
          attributes: {
            address: "PoolAddress111111111111111111111111111111",
            name: "SAMPLE / SOL",
            reserve_in_usd: "800000",
            volume_usd: { h24: "250000" },
            pool_created_at: "2026-08-01T00:00:00Z",
            base_token_price_usd: "1.25",
          },
          relationships: {
            base_token: { data: { id: "solana_mint", type: "token" } },
            dex: { data: { id: "raydium", type: "dex" } },
          },
        },
      ],
      included: [
        { id: "solana_mint", type: "token", attributes: { address: "MintAddress", symbol: "SAMPLE", name: "Sample Token", decimals: 6 } },
        { id: "raydium", type: "dex", attributes: { name: "Raydium" } },
      ],
    });
    expect(pools[0]?.dex).toBe("Raydium");
    expect(pools[0]?.liquidityUsd).toBe(800000);
    expect(pools[0]?.baseSymbol).toBe("SAMPLE");
    const candles = mapOhlcv({
      data: { attributes: { ohlcv_list: [[1_700_000_000, 1, 2, 0.5, 1.5, 10], [1_700_000_100], [1_700_000_200, 1, 1, 1, 1, 0]] } },
    });
    expect(candles).toHaveLength(2);
    expect(candles[1]?.volume).toBe(0);
  });
});
