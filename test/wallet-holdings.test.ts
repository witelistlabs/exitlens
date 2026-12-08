import { describe, expect, it } from "vitest";
import { USDC_MINT } from "@/lib/calc/slippage";
import type { QuoteRung } from "@/lib/types";
import { PublicKey } from "@solana/web3.js";
import { exitHref, positionSizeFromQuery } from "@/lib/page-query";
import { bagCost, bagQuotePlan, EXAMPLE_WALLET_ADDRESS, holdingsFromParsedAccounts, nativeSolHolding, totalShortfall, valueBags, WSOL_MINT, type Bag } from "@/lib/wallet/holdings";

const MINT_A = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const MINT_B = "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx";

function account(mint: string, amount: string, decimals: number) {
  return { account: { data: { parsed: { info: { mint, tokenAmount: { amount, decimals } } } } } };
}

function bag(partial: Partial<Bag>): Bag {
  return { mint: MINT_A, amountRaw: "1", decimals: 5, amount: 1, symbol: "A", name: "A", imageUrl: null, priceUsd: 1, totalReserveUsd: null, valueUsd: 1, ...partial };
}

describe("wallet holdings", () => {
  it("sums accounts per mint and drops zero balances and NFTs", () => {
    const holdings = holdingsFromParsedAccounts([
      account(MINT_A, "150000", 5),
      account(MINT_A, "50000", 5),
      account(MINT_B, "0", 8),
      account("NftMint1111111111111111111111111111111111111", "1", 0),
      { account: { data: { parsed: { info: { mint: MINT_B } } } } },
    ]);
    expect(holdings).toEqual([{ mint: MINT_A, amountRaw: "200000", decimals: 5, amount: 2 }]);
  });

  it("keeps large raw amounts exact", () => {
    const [holding] = holdingsFromParsedAccounts([account(MINT_A, "123456789012345678901", 5)]);
    expect(holding.amountRaw).toBe("123456789012345678901");
    expect(holding.amount).toBeCloseTo(1_234_567_890_123_456.789, 0);
  });

  it("treats native SOL as wrapped SOL and skips an empty balance", () => {
    expect(nativeSolHolding(1_500_000_000)).toEqual({ mint: WSOL_MINT, amountRaw: "1500000000", decimals: 9, amount: 1.5 });
    expect(nativeSolHolding(0)).toBeNull();
  });

  it("values bags and sorts by value with unpriced bags last", () => {
    const bags = valueBags(
      [
        { mint: MINT_A, amountRaw: "1", decimals: 0, amount: 10 },
        { mint: MINT_B, amountRaw: "1", decimals: 0, amount: 1000 },
        { mint: WSOL_MINT, amountRaw: "1", decimals: 0, amount: 2 },
      ],
      {
        [MINT_A]: { symbol: "BONK", name: "Bonk", imageUrl: null, priceUsd: 2, totalReserveUsd: null },
        [MINT_B]: { symbol: "ATLAS", name: "Star Atlas", imageUrl: null, priceUsd: 0.5, totalReserveUsd: null },
      },
    );
    expect(bags.map((item) => [item.mint, item.valueUsd])).toEqual([
      [MINT_B, 500],
      [MINT_A, 20],
      [WSOL_MINT, null],
    ]);
  });
});

describe("bag quote plan", () => {
  it("sizes the quote at the bag value so the quoted amount is the bag", () => {
    const plan = bagQuotePlan(bag({ priceUsd: 0.25, valueUsd: 1234.5678, decimals: 9 }), 1.5);
    expect(plan).toEqual({
      ok: true,
      params: { mint: MINT_A, decimals: 9, sizeUsd: 1234.57, referencePriceUsd: 0.25, slippageBps: 150, referenceKind: "indicative_coingecko" },
    });
  });

  it("sends the bag value to the exit simulator as the position size", () => {
    expect(exitHref(MINT_A, 1234.567)).toBe(`/exit?mint=${encodeURIComponent(MINT_A)}&size=1234.57`);
    expect(exitHref(MINT_A, 2500)).toBe(`/exit?mint=${encodeURIComponent(MINT_A)}&size=2500`);
    expect(exitHref(MINT_A, null)).toBe(`/exit?mint=${encodeURIComponent(MINT_A)}`);
    expect(positionSizeFromQuery("1234.57")).toBe(1234.57);
    expect(positionSizeFromQuery("2500")).toBe(2500);
    expect(positionSizeFromQuery("0")).toBeNull();
    expect(positionSizeFromQuery("nope")).toBeNull();
    expect(positionSizeFromQuery(null)).toBeNull();
  });

  it("leaves an over cap or non decimal size off the exit link", () => {
    const mintOnly = `/exit?mint=${encodeURIComponent(MINT_A)}`;
    expect(exitHref(MINT_A, 10_000_001)).toBe(mintOnly);
    expect(exitHref(MINT_A, 20_000_000)).toBe(mintOnly);
    expect(exitHref(MINT_A, 1e20)).toBe(mintOnly);
    expect(positionSizeFromQuery("10000001")).toBeNull();
    expect(positionSizeFromQuery("1e20")).toBeNull();
    expect(positionSizeFromQuery("0x10")).toBeNull();
    expect(positionSizeFromQuery("2500")).toBe(2500);
  });

  it("explains why a bag is not quoted", () => {
    expect(bagQuotePlan(bag({ mint: USDC_MINT }), 1).ok).toBe(false);
    expect(bagQuotePlan(bag({ priceUsd: null, valueUsd: null }), 1)).toMatchObject({ ok: false, reason: expect.stringContaining("No CoinGecko price") });
    expect(bagQuotePlan(bag({ valueUsd: 0.4 }), 1)).toMatchObject({ ok: false, reason: expect.stringContaining("Under US$1") });
    expect(bagQuotePlan(bag({ valueUsd: 20_000_000 }), 1)).toMatchObject({ ok: false, reason: expect.stringContaining("10,000,000") });
  });
});

function rung(sell: Partial<NonNullable<QuoteRung["sell"]>> | null): QuoteRung {
  return {
    multiple: 1,
    sizeUsd: 1000,
    sell: sell
      ? {
          dataKind: "live_executable",
          fetchedAt: "2026-12-05T00:00:00.000Z",
          inputAmount: 1,
          outputAmount: 1,
          proceedsUsd: 990,
          effectivePriceUsd: 1,
          slippageVsReferencePercent: 1,
          signedImpactPercent: -0.5,
          adverseImpactPercent: 0.5,
          feeBps: 5,
          estimatedFeeUsd: 0.5,
          minimumOutput: 1,
          router: "test",
          ...sell,
        }
      : null,
    buy: null,
    sellError: sell ? null : "No route.",
    buyError: null,
  };
}

describe("example wallet", () => {
  it("is the known public address and can be read without a signature", () => {
    expect(EXAMPLE_WALLET_ADDRESS).toBe("ASTyfSima4LLAdDgoFGkgqoKowG1LZFDr9fAQrg7iaJZ");
    expect(new PublicKey(EXAMPLE_WALLET_ADDRESS).toBase58()).toBe(EXAMPLE_WALLET_ADDRESS);
  });
});

describe("bag cost", () => {
  it("uses the existing cost reading and tolerance rule", () => {
    const cost = bagCost(1000, rung({}), 1);
    expect(cost?.reading.bindingBps).toBe(100);
    expect(cost?.reading.shortfallUsd).toBe(10);
    expect(cost?.past).toBe(false);
    expect(bagCost(1000, rung({ slippageVsReferencePercent: 4.5 }), 1)?.past).toBe(true);
    expect(bagCost(1000, rung(null), 1)).toBeNull();
  });

  it("totals the shortfall only across bags with a reading", () => {
    const a = bagCost(1000, rung({ proceedsUsd: 990 }), 1);
    const b = bagCost(1000, rung({ proceedsUsd: 955 }), 1);
    expect(totalShortfall([a, null, b])).toEqual({ usd: 55, counted: 2 });
  });
});
