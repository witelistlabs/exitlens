import type { AuthorityState, Category } from "@/lib/calc/categories";
import type { Concentration } from "@/lib/calc/concentration";
import type { Dimension } from "@/lib/calc/dimensions";
import type { FactorNotes } from "@/lib/calc/notes";
import type { VolumeConsistency } from "@/lib/calc/volume";
import type { QuoteSideView } from "@/lib/quotes/build";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type PoolView = {
  address: string;
  name: string | null;
  dex: string | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  ageDays: number | null;
  priceUsd: number | null;
  share: number | null;
};

export type TokenDetail = {
  demo: boolean;
  mint: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  fetchedAt: string;
  priceOnchainUsd: number | null;
  priceCoinUsd: number | null;
  referencePriceUsd: number | null;
  referenceSource: "coingecko_coin" | "coingecko_onchain" | "recorded_sample" | null;
  fdvOnchainUsd: number | null;
  fdvCoinUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  pools: PoolView[];
  concentration: Concentration;
  candles: Candle[];
  ohlcvPoolAddress: string | null;
  ohlcvPoolName: string | null;
  volume: VolumeConsistency;
  meanAbsoluteReturn: number | null;
  returnCount: number;
  authorities: {
    mint: AuthorityState;
    freeze: AuthorityState;
    mintAddress: string | null;
    freezeAddress: string | null;
    source: string | null;
  };
  holders: {
    count: number | null;
    top10Percent: number | null;
    updatedAt: string | null;
  };
  dimensions: Dimension[];
  notes: FactorNotes;
  warnings: string[];
};

export type MarketRow = {
  id: string;
  mint: string;
  symbol: string | null;
  name: string | null;
  dex: string | null;
  poolName: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  ageDays: number | null;
  liquidityBand: Category | null;
  poolCount: number | null;
  demo: boolean;
  /** Token image from CoinGecko, only when the API returned a real one. */
  imageUrl?: string | null;
  /** Base token price change over 24h in percent, as returned by CoinGecko. */
  priceChange24hPercent?: number | null;
  fdvUsd?: number | null;
  marketCapUsd?: number | null;
};

export type QuoteRung = {
  multiple: number;
  sizeUsd: number;
  sell: QuoteSideView | null;
  buy: QuoteSideView | null;
  sellError: string | null;
  buyError: string | null;
};

export type QuoteLadder = {
  demo: boolean;
  fetchedAt: string;
  mint: string;
  referencePriceUsd: number;
  referenceKind: "indicative_coingecko" | "user_input";
  slippageBps: number;
  assumption: string;
  rungs: QuoteRung[];
};

export type { Category, Dimension, QuoteSideView };
