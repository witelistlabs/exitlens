export type PoolLiquidity = {
  id: string;
  liquidityUsd: number | null;
};

export type ConcentrationShare = {
  id: string;
  liquidityUsd: number | null;
  share: number | null;
};

export type Concentration = {
  poolCount: number;
  pricedPoolCount: number;
  totalUsd: number | null;
  topShare: number | null;
  hhi: number | null;
  shares: ConcentrationShare[];
};

export function liquidityConcentration(pools: PoolLiquidity[]): Concentration {
  const priced = pools.filter(
    (pool) => pool.liquidityUsd != null && Number.isFinite(pool.liquidityUsd) && pool.liquidityUsd >= 0,
  );
  const total = priced.reduce((sum, pool) => sum + (pool.liquidityUsd as number), 0);
  const totalUsd = priced.length === 0 ? null : total;
  const shares = pools.map((pool) => {
    const usable = pool.liquidityUsd != null && Number.isFinite(pool.liquidityUsd) && pool.liquidityUsd >= 0;
    const share = totalUsd != null && totalUsd > 0 && usable ? (pool.liquidityUsd as number) / totalUsd : null;
    return { id: pool.id, liquidityUsd: usable ? pool.liquidityUsd : pool.liquidityUsd, share };
  });
  const hhi =
    totalUsd != null && totalUsd > 0
      ? shares.reduce((sum, pool) => sum + (pool.share == null ? 0 : pool.share ** 2), 0)
      : null;
  const topShare = shares.reduce<number | null>((max, pool) => {
    if (pool.share == null) return max;
    return max == null ? pool.share : Math.max(max, pool.share);
  }, null);
  return {
    poolCount: pools.length,
    pricedPoolCount: priced.length,
    totalUsd,
    topShare,
    hhi,
    shares,
  };
}
