import { describe, expect, it } from "vitest";
import { mapPools, usableImageUrl } from "@/lib/coingecko/map";

function payload(attributes: Record<string, unknown>, image?: string) {
  return {
    data: [
      {
        id: "solana_pool",
        type: "pool",
        attributes: { address: "PoolAddress111111111111111111111111111111", name: "TKN / SOL", reserve_in_usd: "100000", ...attributes },
        relationships: { base_token: { data: { id: "solana_mint", type: "token" } } },
      },
    ],
    included: [{ id: "solana_mint", type: "token", attributes: { address: "MintAddress", symbol: "TKN", name: "Token", decimals: 6, image_url: image } }],
  };
}

describe("Discover fields from CoinGecko pools", () => {
  it("reads 24h price change, FDV and market cap as returned", () => {
    const [pool] = mapPools(payload({ price_change_percentage: { h1: "-2", h24: "-23.815" }, fdv_usd: "107175.56", market_cap_usd: "98000" }));
    expect(pool?.priceChange24hPercent).toBeCloseTo(-23.815, 10);
    expect(pool?.fdvUsd).toBeCloseTo(107175.56, 6);
    expect(pool?.marketCapUsd).toBe(98000);
  });

  it("leaves them null when CoinGecko does not return them", () => {
    const [pool] = mapPools(payload({ market_cap_usd: null }));
    expect(pool?.priceChange24hPercent).toBeNull();
    expect(pool?.fdvUsd).toBeNull();
    expect(pool?.marketCapUsd).toBeNull();
  });

  it("keeps a real token image and drops the placeholder", () => {
    const real = "https://coin-images.coingecko.com/coins/images/1/large/tkn.png";
    expect(mapPools(payload({}, real))[0]?.baseImage).toBe(real);
    expect(mapPools(payload({}, "missing.png"))[0]?.baseImage).toBeNull();
    expect(usableImageUrl("https://assets.coingecko.com/coins/images/missing_large.png")).toBeNull();
    expect(usableImageUrl("http://example.com/a.png")).toBeNull();
    expect(usableImageUrl(null)).toBeNull();
  });
});
