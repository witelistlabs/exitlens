import { liquidityDepthCategory } from "@/lib/calc/categories";
import { ageDays } from "@/lib/calc/age";
import { mapCoinMarket, mapOhlcv, mapPools, mapTokenCore, mapTokenInfo } from "@/lib/coingecko/map";
import { sampleSearch, sampleToken, sampleTrending, SAMPLE_MINT } from "@/lib/demo/sample";
import { DataError, isDemoMode } from "@/lib/errors";
import { authorityFromDecoded, parseCoinGeckoAuthority } from "@/lib/solana/mint";
import { cgGet, cgGetOptional } from "@/lib/server/coingecko";
import { canonicalMint, readMintFromRpc } from "@/lib/server/solana";
import { composeToken } from "@/lib/token/compose";
import type { MarketRow, PoolView, TokenDetail } from "@/lib/types";

function assertMint(value: string): string {
  try {
    return canonicalMint(value);
  } catch {
    throw new DataError("That does not look like a Solana address.", 400, "input");
  }
}

function cleanQuery(value: string): string {
  const cleaned = value.replace(/[^\p{L}\p{N} .\-_$]/gu, "").trim();
  if (cleaned.length < 2 || cleaned.length > 80) {
    throw new DataError("Enter 2 to 80 characters.", 400, "input");
  }
  return cleaned;
}

function subjectPrice(pool: ReturnType<typeof mapPools>[number], mint: string): number | null {
  if (pool.baseAddress === mint) return pool.basePriceUsd;
  if (pool.quoteAddress === mint) return pool.quotePriceUsd;
  return pool.basePriceUsd;
}

function toPoolViews(pools: ReturnType<typeof mapPools>, mint: string, nowMs: number): PoolView[] {
  return pools
    .filter((pool) => pool.baseAddress === mint || pool.quoteAddress === mint || pool.baseAddress == null)
    .map((pool) => ({
      address: pool.address,
      name: pool.name,
      dex: pool.dex,
      liquidityUsd: pool.liquidityUsd,
      volume24hUsd: pool.volume24hUsd,
      createdAt: pool.createdAt,
      ageDays: ageDays(pool.createdAt, nowMs),
      priceUsd: subjectPrice(pool, mint),
      share: null,
    }));
}

export async function loadToken(mintInput: string): Promise<TokenDetail> {
  const mint = assertMint(mintInput);
  const nowMs = Date.now();
  if (isDemoMode()) {
    if (mint !== SAMPLE_MINT) {
      throw new DataError("Demo mode has one recorded token. Search for SAMPLE, or turn DEMO_MODE off to use CoinGecko.", 404, "demo");
    }
    return sampleToken(nowMs);
  }

  const warnings: string[] = [];
  const [tokenPayload, poolPayload, infoPayload] = await Promise.all([
    cgGet(`/onchain/networks/solana/tokens/${mint}?include=top_pools`),
    cgGetOptional(`/onchain/networks/solana/tokens/${mint}/pools?include=base_token,quote_token,dex&page=1`).catch((error: unknown) => {
      warnings.push(error instanceof Error ? error.message : "Pool list failed.");
      return null;
    }),
    cgGetOptional(`/onchain/networks/solana/tokens/${mint}/info`),
  ]);

  const core = mapTokenCore(tokenPayload);
  if (!core?.address) {
    throw new DataError("CoinGecko has no Solana token for that address.", 404, "coingecko");
  }

  let mapped = poolPayload ? mapPools(poolPayload) : [];
  if (mapped.length === 0) {
    mapped = mapPools(tokenPayload);
    if (mapped.length === 0) warnings.push("No Solana pools were returned for this token.");
  }

  const info = infoPayload ? mapTokenInfo(infoPayload) : null;
  const pools = toPoolViews(mapped, mint, nowMs);
  const deepest = [...pools].sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))[0];
  const [ohlcvPayload, coinPayload, rpcResult] = await Promise.all([
    deepest
      ? cgGetOptional(
          `/onchain/networks/solana/pools/${deepest.address}/ohlcv/day?aggregate=1&limit=30&currency=usd&include_empty_intervals=true`,
        )
      : Promise.resolve(null),
    cgGetOptional(`/coins/solana/contract/${mint}`),
    readMintFromRpc(mint).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ]);

  const candles = ohlcvPayload ? mapOhlcv(ohlcvPayload) : [];
  if (deepest && candles.length === 0) warnings.push("Daily OHLCV was not returned for the deepest pool.");
  const coin = coinPayload ? mapCoinMarket(coinPayload) : null;
  if (!coin) warnings.push("CoinGecko coin data was not available for this mint. FDV and reference price fall back to on-chain token data when that exists.");

  let authorities: TokenDetail["authorities"] = {
    mint: "unknown",
    freeze: "unknown",
    mintAddress: null,
    freezeAddress: null,
    source: null,
  };
  if (rpcResult.ok && rpcResult.value) {
    authorities = {
      mint: authorityFromDecoded(rpcResult.value.mintAuthority),
      freeze: authorityFromDecoded(rpcResult.value.freezeAuthority),
      mintAddress: rpcResult.value.mintAuthority,
      freezeAddress: rpcResult.value.freezeAuthority,
      source: "solana_rpc",
    };
  } else {
    warnings.push("Solana RPC did not return the mint account. Authority fields use CoinGecko token info when that payload includes them.");
    if (info) {
      const mintAuthority = parseCoinGeckoAuthority(info.mintAuthority);
      const freezeAuthority = parseCoinGeckoAuthority(info.freezeAuthority);
      authorities = {
        mint: mintAuthority.state,
        freeze: freezeAuthority.state,
        mintAddress: mintAuthority.address,
        freezeAddress: freezeAuthority.address,
        source: "coingecko_token_info",
      };
    }
  }

  const referencePriceUsd = coin?.priceUsd ?? core.priceUsd;
  const referenceSource = coin?.priceUsd != null ? "coingecko_coin" : core.priceUsd != null ? "coingecko_onchain" : null;

  return composeToken({
    demo: false,
    mint,
    name: core.name ?? info?.name ?? null,
    symbol: core.symbol ?? info?.symbol ?? null,
    decimals: core.decimals ?? info?.decimals ?? null,
    imageUrl: core.imageUrl ?? info?.imageUrl ?? null,
    coingeckoCoinId: core.coingeckoCoinId ?? info?.coingeckoCoinId ?? coin?.coinId ?? null,
    fetchedAt: new Date(nowMs).toISOString(),
    priceOnchainUsd: core.priceUsd,
    priceCoinUsd: coin?.priceUsd ?? null,
    referencePriceUsd,
    referenceSource,
    fdvOnchainUsd: core.fdvUsd,
    fdvCoinUsd: coin?.fdvUsd ?? null,
    marketCapUsd: coin?.marketCapUsd ?? core.marketCapUsd,
    totalReserveUsd: core.totalReserveUsd,
    volume24hUsd: core.volume24hUsd,
    pools,
    candles,
    ohlcvPoolAddress: deepest?.address ?? null,
    ohlcvPoolName: deepest?.name ?? null,
    authorities,
    holders: {
      count: info?.holderCount ?? null,
      top10Percent: info?.top10Percent ?? null,
      updatedAt: info?.holdersUpdatedAt ?? null,
    },
    warnings,
  });
}

export async function searchMarkets(query: string): Promise<{ demo: boolean; fetchedAt: string; hits: MarketRow[]; message: string | null }> {
  const cleaned = cleanQuery(query);
  const nowMs = Date.now();
  if (isDemoMode()) {
    const sample = sampleSearch(cleaned, nowMs);
    return { demo: true, fetchedAt: new Date(nowMs).toISOString(), hits: sample.hits, message: sample.message };
  }
  const payload = await cgGet(
    `/onchain/search/pools?query=${encodeURIComponent(cleaned)}&network=solana&include=base_token,quote_token,dex&page=1`,
  );
  const pools = mapPools(payload);
  const grouped = new Map<string, MarketRow & { bestLiquidity: number }>();
  for (const pool of pools) {
    if (!pool.baseAddress) continue;
    const existing = grouped.get(pool.baseAddress);
    if (!existing) {
      grouped.set(pool.baseAddress, {
        id: pool.baseAddress,
        mint: pool.baseAddress,
        symbol: pool.baseSymbol,
        name: pool.baseName,
        dex: pool.dex,
        poolName: pool.name,
        priceUsd: pool.basePriceUsd,
        liquidityUsd: pool.liquidityUsd,
        volume24hUsd: pool.volume24hUsd,
        ageDays: ageDays(pool.createdAt, nowMs),
        liquidityBand: liquidityDepthCategory(pool.liquidityUsd),
        poolCount: 1,
        demo: false,
        imageUrl: pool.baseImage,
        priceChange24hPercent: pool.priceChange24hPercent,
        fdvUsd: pool.fdvUsd,
        marketCapUsd: pool.marketCapUsd,
        bestLiquidity: pool.liquidityUsd ?? -1,
      });
      continue;
    }
    existing.poolCount = (existing.poolCount ?? 1) + 1;
    if (pool.liquidityUsd != null) {
      existing.liquidityUsd = (existing.liquidityUsd ?? 0) + pool.liquidityUsd;
    }
    if ((pool.liquidityUsd ?? -1) > existing.bestLiquidity) {
      existing.bestLiquidity = pool.liquidityUsd ?? -1;
      existing.dex = pool.dex;
      existing.poolName = pool.name;
      existing.priceUsd = pool.basePriceUsd ?? existing.priceUsd;
      existing.volume24hUsd = pool.volume24hUsd;
      existing.ageDays = ageDays(pool.createdAt, nowMs);
      existing.priceChange24hPercent = pool.priceChange24hPercent;
      existing.fdvUsd = pool.fdvUsd ?? existing.fdvUsd;
      existing.marketCapUsd = pool.marketCapUsd ?? existing.marketCapUsd;
    }
    existing.imageUrl = existing.imageUrl ?? pool.baseImage;
    existing.liquidityBand = liquidityDepthCategory(existing.liquidityUsd);
  }
  return {
    demo: false,
    fetchedAt: new Date(nowMs).toISOString(),
    hits: [...grouped.values()].map((row) => ({
      id: row.id,
      mint: row.mint,
      symbol: row.symbol,
      name: row.name,
      dex: row.dex,
      poolName: row.poolName,
      priceUsd: row.priceUsd,
      liquidityUsd: row.liquidityUsd,
      volume24hUsd: row.volume24hUsd,
      ageDays: row.ageDays,
      liquidityBand: row.liquidityBand,
      poolCount: row.poolCount,
      demo: row.demo,
      imageUrl: row.imageUrl ?? null,
      priceChange24hPercent: row.priceChange24hPercent ?? null,
      fdvUsd: row.fdvUsd ?? null,
      marketCapUsd: row.marketCapUsd ?? null,
    })),
    message: grouped.size === 0 ? "No Solana token matched that search." : null,
  };
}

export async function trendingMarkets(): Promise<{ demo: boolean; fetchedAt: string; rows: MarketRow[]; message: string | null }> {
  const nowMs = Date.now();
  if (isDemoMode()) {
    return {
      demo: true,
      fetchedAt: new Date(nowMs).toISOString(),
      rows: sampleTrending(nowMs),
      message: "Sample trending rows for the recorded token.",
    };
  }
  const payload = await cgGet("/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=24h&page=1");
  const rows = mapPools(payload).flatMap((pool): MarketRow[] => {
    if (!pool.baseAddress) return [];
    return [
      {
        id: pool.address,
        mint: pool.baseAddress,
        symbol: pool.baseSymbol,
        name: pool.baseName,
        dex: pool.dex,
        poolName: pool.name,
        priceUsd: pool.basePriceUsd,
        liquidityUsd: pool.liquidityUsd,
        volume24hUsd: pool.volume24hUsd,
        ageDays: ageDays(pool.createdAt, nowMs),
        liquidityBand: liquidityDepthCategory(pool.liquidityUsd),
        poolCount: null,
        demo: false,
        imageUrl: pool.baseImage,
        priceChange24hPercent: pool.priceChange24hPercent,
        fdvUsd: pool.fdvUsd,
        marketCapUsd: pool.marketCapUsd,
      },
    ];
  });
  return {
    demo: false,
    fetchedAt: new Date(nowMs).toISOString(),
    rows,
    message: rows.length === 0 ? "CoinGecko returned no trending Solana pools." : null,
  };
}
