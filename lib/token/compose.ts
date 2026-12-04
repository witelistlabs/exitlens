import { buildCoreDimensions } from "@/lib/calc/dimensions";
import { liquidityConcentration } from "@/lib/calc/concentration";
import { factorNotes } from "@/lib/calc/notes";
import { meanAbsoluteReturn } from "@/lib/calc/volatility";
import { volumeConsistency } from "@/lib/calc/volume";
import type { TokenDetail, PoolView } from "@/lib/types";

export function composeToken(draft: Omit<TokenDetail, "pools" | "concentration" | "volume" | "meanAbsoluteReturn" | "returnCount" | "dimensions" | "notes"> & { pools: PoolView[] }): TokenDetail {
  const concentration = liquidityConcentration(draft.pools.map((pool) => ({ id: pool.address, liquidityUsd: pool.liquidityUsd })));
  const shareById = new Map(concentration.shares.map((share) => [share.id, share.share]));
  const pools = draft.pools.map((pool) => ({ ...pool, share: shareById.get(pool.address) ?? null }));
  const ages = pools.map((pool) => pool.ageDays).filter((age): age is number => age != null && Number.isFinite(age));
  const deepest = [...pools].sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))[0];
  const closes = [...draft.candles].sort((a, b) => a.time - b.time).map((candle) => candle.close);
  const returns = meanAbsoluteReturn(closes);
  const volume = volumeConsistency(draft.candles.map((candle) => candle.volume));
  const fdvUsd = draft.fdvCoinUsd ?? draft.fdvOnchainUsd;
  const dimensions = buildCoreDimensions({
    concentration,
    deepestDays: deepest?.ageDays ?? null,
    newestDays: ages.length ? Math.min(...ages) : null,
    oldestDays: ages.length ? Math.max(...ages) : null,
    volume,
    meanAbsoluteReturn: returns.meanAbsoluteReturn,
    returnCount: returns.returnCount,
    referencePriceUsd: draft.referencePriceUsd,
    fdvUsd,
    mint: draft.authorities.mint,
    freeze: draft.authorities.freeze,
    mintAddress: draft.authorities.mintAddress,
    freezeAddress: draft.authorities.freezeAddress,
    authoritySource: draft.authorities.source,
    holderCount: draft.holders.count,
    top10Percent: draft.holders.top10Percent,
    holdersUpdatedAt: draft.holders.updatedAt,
    observedAt: draft.fetchedAt,
    sample: draft.demo,
  });
  const notes = factorNotes({
    deepestDays: deepest?.ageDays ?? null,
    newestDays: ages.length ? Math.min(...ages) : null,
    poolCount: pools.length,
    concentration,
    volume,
    mint: draft.authorities.mint,
    freeze: draft.authorities.freeze,
    mintAddress: draft.authorities.mintAddress,
    freezeAddress: draft.authorities.freezeAddress,
  });
  return {
    ...draft,
    pools,
    concentration,
    volume,
    meanAbsoluteReturn: returns.meanAbsoluteReturn,
    returnCount: returns.returnCount,
    dimensions,
    notes,
  };
}
