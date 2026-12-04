import { liquidityDepthCategory } from "@/lib/calc/categories";
import { ageDays } from "@/lib/calc/age";
import { QUOTE_MULTIPLES, USDC_DECIMALS, toRawAmount } from "@/lib/calc/slippage";
import { sampleAdverseImpactPercent } from "@/lib/demo/curve";
import { buildBuySide, buildSellSide, type NormalisedQuote } from "@/lib/quotes/build";
import { composeToken } from "@/lib/token/compose";
import type { Candle, MarketRow, QuoteLadder, TokenDetail } from "@/lib/types";

export const SAMPLE_MINT = "945oAWsDy8DV1H9svAvj9f3gUKz6QLr7drZchUDsS7XW";

const POOLS = [
  {
    address: "96RMRM6H2tugCBWjwWoJaEDYzW8SZBYkawdM9BwoAunp",
    dex: "Raydium",
    name: "SAMPLE / SOL",
    liquidityUsd: 800_000,
    volume24hUsd: 250_000,
    ageDays: 120,
  },
  {
    address: "B1B2hkM1nnY6aj4tfdwVqnhxrbSPk9CFDw6sWYZDuKH",
    dex: "Orca",
    name: "SAMPLE / USDC",
    liquidityUsd: 150_000,
    volume24hUsd: 40_000,
    ageDays: 40,
  },
  {
    address: "2c9GQHQWrWnjeZ3d2VqSW7o8pgqehMmfpKbh3DTayJha",
    dex: "Meteora",
    name: "SAMPLE / SOL",
    liquidityUsd: 50_000,
    volume24hUsd: 8_000,
    ageDays: 10,
  },
] as const;

const CLOSES = [1, 1.02, 1.01, 1.03, 1.025, 1.04, 1.03, 1.045, 1.035, 1.05, 1.048, 1.055, 1.05, 1.06, 1.052, 1.058];
const VOLUMES = [100, 120, 80, 90, 110, 95, 130, 70, 400, 100, 90, 0, 105, 115, 108, 112];

function candles(nowMs: number): Candle[] {
  return CLOSES.map((close, index) => {
    const previous = CLOSES[index - 1] ?? close;
    const open = previous;
    const time = Math.floor((nowMs - (CLOSES.length - index) * 86_400_000) / 1000);
    return {
      time,
      open,
      high: Math.max(open, close) * 1.004,
      low: Math.min(open, close) * 0.996,
      close,
      volume: VOLUMES[index] ?? 0,
    };
  });
}

export function sampleToken(nowMs = Date.now()): TokenDetail {
  const fetchedAt = new Date(nowMs).toISOString();
  const day = 86_400_000;
  return composeToken({
    demo: true,
    mint: SAMPLE_MINT,
    name: "Sample Token",
    symbol: "SAMPLE",
    decimals: 6,
    imageUrl: null,
    coingeckoCoinId: null,
    fetchedAt,
    priceOnchainUsd: 1,
    priceCoinUsd: 1,
    referencePriceUsd: 1,
    referenceSource: "recorded_sample",
    fdvOnchainUsd: 5_000_000,
    fdvCoinUsd: 5_200_000,
    marketCapUsd: 4_800_000,
    totalReserveUsd: 420_000,
    volume24hUsd: 298_000,
    pools: POOLS.map((pool) => ({
      address: pool.address,
      name: pool.name,
      dex: pool.dex,
      liquidityUsd: pool.liquidityUsd,
      volume24hUsd: pool.volume24hUsd,
      createdAt: new Date(nowMs - pool.ageDays * day).toISOString(),
      ageDays: ageDays(new Date(nowMs - pool.ageDays * day).toISOString(), nowMs),
      priceUsd: 1,
      share: null,
    })),
    candles: candles(nowMs),
    ohlcvPoolAddress: POOLS[0].address,
    ohlcvPoolName: POOLS[0].name,
    authorities: {
      mint: "unset",
      freeze: "unset",
      mintAddress: null,
      freezeAddress: null,
      source: "recorded sample",
    },
    holders: {
      count: 12_000,
      top10Percent: 32.5,
      updatedAt: fetchedAt,
    },
    warnings: ["Sample data. These figures are a recorded fixture, not a live market."],
  });
}

export function sampleTrending(nowMs = Date.now()): MarketRow[] {
  const token = sampleToken(nowMs);
  return token.pools.map((pool) => ({
    id: pool.address,
    mint: token.mint,
    symbol: token.symbol,
    name: token.name,
    dex: pool.dex,
    poolName: pool.name,
    priceUsd: token.referencePriceUsd,
    liquidityUsd: pool.liquidityUsd,
    volume24hUsd: pool.volume24hUsd,
    ageDays: pool.ageDays,
    liquidityBand: liquidityDepthCategory(pool.liquidityUsd),
    poolCount: null,
    demo: true,
  }));
}

export function sampleSearch(query: string, nowMs = Date.now()): { hits: MarketRow[]; message: string | null } {
  const token = sampleToken(nowMs);
  const needle = query.trim().toLowerCase();
  const matches =
    needle.length === 0 ||
    token.symbol?.toLowerCase().includes(needle) ||
    token.name?.toLowerCase().includes(needle) ||
    token.mint.toLowerCase() === needle;
  if (!matches) {
    return {
      hits: [],
      message: "Demo mode only includes the recorded sample. Search for SAMPLE.",
    };
  }
  const deepest = [...token.pools].sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))[0];
  return {
    hits: [
      {
        id: token.mint,
        mint: token.mint,
        symbol: token.symbol,
        name: token.name,
        dex: deepest?.dex ?? null,
        poolName: deepest?.name ?? null,
        priceUsd: token.referencePriceUsd,
        liquidityUsd: token.concentration.totalUsd,
        volume24hUsd: token.volume24hUsd,
        ageDays: deepest?.ageDays ?? null,
        liquidityBand: liquidityDepthCategory(token.concentration.totalUsd),
        poolCount: token.pools.length,
        demo: true,
      },
    ],
    message: null,
  };
}

export function sampleLadder(input: {
  mint: string;
  decimals: number;
  sizeUsd: number;
  referencePriceUsd: number;
  slippageBps: number;
  referenceKind: QuoteLadder["referenceKind"];
  nowMs?: number;
}): QuoteLadder {
  const fetchedAt = new Date(input.nowMs ?? Date.now()).toISOString();
  const rungs = QUOTE_MULTIPLES.map((multiple) => {
    const sizeUsd = input.sizeUsd * multiple;
    const sellImpact = sampleAdverseImpactPercent(sizeUsd, "sell");
    const buyImpact = sampleAdverseImpactPercent(sizeUsd, "buy");
    const tokens = sizeUsd / input.referencePriceUsd;
    const sellEffective = input.referencePriceUsd * (1 - sellImpact / 100);
    const sellProceeds = tokens * sellEffective;
    const buyEffective = input.referencePriceUsd * (1 + buyImpact / 100);
    const tokensOut = sizeUsd / buyEffective;
    const sellQuote: NormalisedQuote = {
      inAmountRaw: toRawAmount(tokens, input.decimals),
      outAmountRaw: toRawAmount(sellProceeds, USDC_DECIMALS),
      otherAmountThresholdRaw: toRawAmount(sellProceeds * (1 - input.slippageBps / 10_000), USDC_DECIMALS),
      signedImpactPercent: -sellImpact,
      adverseImpactPercent: sellImpact,
      feeBps: 2,
      router: "sample",
    };
    const buyQuote: NormalisedQuote = {
      inAmountRaw: toRawAmount(sizeUsd, USDC_DECIMALS),
      outAmountRaw: toRawAmount(tokensOut, input.decimals),
      otherAmountThresholdRaw: toRawAmount(tokensOut * (1 - input.slippageBps / 10_000), input.decimals),
      signedImpactPercent: -buyImpact,
      adverseImpactPercent: buyImpact,
      feeBps: 2,
      router: "sample",
    };
    return {
      multiple,
      sizeUsd,
      sell: buildSellSide(sellQuote, input.decimals, input.referencePriceUsd, fetchedAt, true),
      buy: buildBuySide(buyQuote, input.decimals, input.referencePriceUsd, fetchedAt, true),
      sellError: null,
      buyError: null,
    };
  });
  return {
    demo: true,
    fetchedAt,
    mint: input.mint,
    referencePriceUsd: input.referencePriceUsd,
    referenceKind: input.referenceKind,
    slippageBps: input.slippageBps,
    assumption: "Sample quotes use a recorded curve. 1 USDC is treated as 1 USD. This is not a live Jupiter quote.",
    rungs,
  };
}
