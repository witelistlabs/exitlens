import type { Candle } from "@/lib/types";

type Json = Record<string, unknown>;

export function asRecord(value: unknown): Json | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Json;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export type MappedPool = {
  address: string;
  name: string | null;
  dex: string | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  baseAddress: string | null;
  baseSymbol: string | null;
  baseName: string | null;
  baseDecimals: number | null;
  baseImage: string | null;
  basePriceUsd: number | null;
  quoteAddress: string | null;
  quoteSymbol: string | null;
  quotePriceUsd: number | null;
  /** Base token price change over 24h in percent, as returned. */
  priceChange24hPercent: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
};

/** CoinGecko serves a placeholder when a token has no image. Treat that as no image. */
export function usableImageUrl(value: string | null): string | null {
  if (!value || !/^https:\/\//.test(value) || /missing(_|\.|\/)/i.test(value)) return null;
  return value;
}

function includedIndex(payload: unknown): Map<string, Json> {
  const map = new Map<string, Json>();
  const included = asRecord(payload)?.included;
  if (!Array.isArray(included)) return map;
  for (const item of included) {
    const row = asRecord(item);
    const id = asString(row?.id);
    const type = asString(row?.type);
    if (row && id && type) map.set(`${type}:${id}`, row);
  }
  return map;
}

function relationId(row: Json, name: string): string | null {
  const rel = asRecord(asRecord(row.relationships)?.[name]);
  return asString(asRecord(rel?.data)?.id);
}

function tokenFields(index: Map<string, Json>, id: string | null) {
  if (!id) {
    return { address: null, symbol: null, name: null, decimals: null, image: null };
  }
  const attrs = asRecord(index.get(`token:${id}`)?.attributes);
  const address = asString(attrs?.address) ?? (id.startsWith("solana_") ? id.slice("solana_".length) : null);
  return {
    address,
    symbol: asString(attrs?.symbol),
    name: asString(attrs?.name),
    decimals: asNumber(attrs?.decimals),
    image: usableImageUrl(asString(attrs?.image_url)),
  };
}

function volume24(value: unknown): number | null {
  if (typeof value === "number" || typeof value === "string") return asNumber(value);
  return asNumber(asRecord(value)?.h24);
}

export function mapPools(payload: unknown): MappedPool[] {
  const index = includedIndex(payload);
  const data = asRecord(payload)?.data;
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const pools: MappedPool[] = [];
  for (const item of rows) {
    const row = asRecord(item);
    if (!row || row.type !== "pool") continue;
    const attrs = asRecord(row.attributes);
    const address = asString(attrs?.address);
    if (!address) continue;
    const base = tokenFields(index, relationId(row, "base_token"));
    const quote = tokenFields(index, relationId(row, "quote_token"));
    const dexId = relationId(row, "dex");
    const dexName = asString(asRecord(index.get(`dex:${dexId}`)?.attributes)?.name) ?? dexId;
    pools.push({
      address,
      name: asString(attrs?.name),
      dex: dexName,
      liquidityUsd: asNumber(attrs?.reserve_in_usd),
      volume24hUsd: volume24(attrs?.volume_usd),
      createdAt: asString(attrs?.pool_created_at),
      baseAddress: base.address,
      baseSymbol: base.symbol,
      baseName: base.name,
      baseDecimals: base.decimals,
      baseImage: base.image,
      basePriceUsd: asNumber(attrs?.base_token_price_usd),
      quoteAddress: quote.address,
      quoteSymbol: quote.symbol,
      quotePriceUsd: asNumber(attrs?.quote_token_price_usd),
      priceChange24hPercent: asNumber(asRecord(attrs?.price_change_percentage)?.h24),
      fdvUsd: asNumber(attrs?.fdv_usd),
      marketCapUsd: asNumber(attrs?.market_cap_usd),
    });
  }
  return pools;
}

export function mapTokenCore(payload: unknown): {
  address: string | null;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
} | null {
  const data = asRecord(asRecord(payload)?.data);
  const attrs = asRecord(data?.attributes);
  if (!attrs) return null;
  return {
    address: asString(attrs.address),
    name: asString(attrs.name),
    symbol: asString(attrs.symbol),
    decimals: asNumber(attrs.decimals),
    imageUrl: usableImageUrl(asString(attrs.image_url)),
    coingeckoCoinId: asString(attrs.coingecko_coin_id),
    priceUsd: asNumber(attrs.price_usd),
    fdvUsd: asNumber(attrs.fdv_usd),
    marketCapUsd: asNumber(attrs.market_cap_usd),
    totalReserveUsd: asNumber(attrs.total_reserve_in_usd),
    volume24hUsd: volume24(attrs.volume_usd),
  };
}

export function mapTokenInfo(payload: unknown): {
  mintAuthority: unknown;
  freezeAuthority: unknown;
  holderCount: number | null;
  top10Percent: number | null;
  holdersUpdatedAt: string | null;
  decimals: number | null;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
} | null {
  const attrs = asRecord(asRecord(asRecord(payload)?.data)?.attributes);
  if (!attrs) return null;
  const holders = asRecord(attrs.holders);
  const distribution = asRecord(holders?.distribution_percentage);
  return {
    mintAuthority: attrs.mint_authority,
    freezeAuthority: attrs.freeze_authority,
    holderCount: asNumber(holders?.count),
    top10Percent: asNumber(distribution?.top_10),
    holdersUpdatedAt: asString(holders?.last_updated),
    decimals: asNumber(attrs.decimals),
    name: asString(attrs.name),
    symbol: asString(attrs.symbol),
    imageUrl: usableImageUrl(asString(attrs.image_url)),
    coingeckoCoinId: asString(attrs.coingecko_coin_id),
  };
}

export function mapCoinMarket(payload: unknown): {
  coinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
} | null {
  const record = asRecord(payload);
  if (!record || record.error) return null;
  const market = asRecord(record.market_data);
  if (!market) return null;
  return {
    coinId: asString(record.id),
    priceUsd: asNumber(asRecord(market.current_price)?.usd),
    fdvUsd: asNumber(asRecord(market.fully_diluted_valuation)?.usd),
    marketCapUsd: asNumber(asRecord(market.market_cap)?.usd),
  };
}

export function mapOhlcv(payload: unknown): Candle[] {
  const list = asRecord(asRecord(asRecord(payload)?.data)?.attributes)?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  const candles: Candle[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const time = asNumber(row[0]);
    const open = asNumber(row[1]);
    const high = asNumber(row[2]);
    const low = asNumber(row[3]);
    const close = asNumber(row[4]);
    const volume = asNumber(row[5]);
    if (time == null || open == null || high == null || low == null || close == null || volume == null) continue;
    candles.push({
      time: time > 10_000_000_000 ? Math.floor(time / 1000) : time,
      open,
      high,
      low,
      close,
      volume,
    });
  }
  candles.sort((a, b) => a.time - b.time);
  return candles;
}
