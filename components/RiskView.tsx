"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buildExecutionDimension } from "@/lib/calc/dimensions";
import { highestCategory, OVERALL_RULE } from "@/lib/calc/categories";
import { formatPct, formatUsd, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { CloseChart } from "@/components/Charts";
import { ExitCapacity } from "@/components/ExitCapacity";
import { usePageToken, useQuotes } from "@/components/state";
import { CategoryText, Eyebrow, Kind, Panel, Skeleton, Timestamp } from "@/components/ui";

export function RiskView() {
  const params = useSearchParams();
  const mint = params.get("mint");
  const { detail, loading, error } = usePageToken(mint);
  const { ladder, rungs, tolerancePercent, sizeUsd, error: quoteError } = useQuotes();

  if (loading && !detail) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading token">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-28" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (error && !detail) return <p className="text-sm text-danger">{error}</p>;
  if (!detail) {
    return (
      <Panel>
        <h1 className="text-xl font-medium">Risk</h1>
        <p className="mt-2 text-sm text-muted">Search for a token on Discover to load its pools, candles, and authorities.</p>
        <Link className="mt-4 inline-block text-sm text-accent" href="/">Go to Discover</Link>
      </Panel>
    );
  }

  const rung = ladder?.rungs.find((item) => item.multiple === 1);
  const firstRungPending = rungs.find((item) => item.multiple === 1)?.status === "pending" && !quoteError;
  const execution = buildExecutionDimension({
    tolerancePercent,
    slippagePercent: rung?.sell?.slippageVsReferencePercent ?? null,
    adverseImpactPercent: rung?.sell?.adverseImpactPercent ?? null,
    quoteAvailable: Boolean(rung?.sell),
    sizeUsd,
    quotedAt: rung?.sell?.fetchedAt ?? null,
    sample: rung?.sell?.dataKind === "sample",
  });
  const dimensions = [...detail.dimensions.filter((dimension) => dimension.id !== "execution"), execution];
  const overall = highestCategory(dimensions.map((dimension) => dimension.category));

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Risk</Eyebrow>
          <h1 className="mt-1 text-xl font-medium">{maskOffensive(detail.symbol) || "Token"} · {maskOffensive(detail.name) || "Name unavailable"}</h1>
          <p className="num text-xs text-muted">{detail.mint}</p>
        </div>
        <Timestamp at={detail.fetchedAt} prefix="Fetched" />
      </header>
      <ExitCapacity
        mint={detail.mint}
        rungs={rungs}
        sizeUsd={sizeUsd}
        tolerancePercent={tolerancePercent}
        quotedAt={ladder?.fetchedAt ?? null}
        sample={Boolean(ladder?.demo || detail.demo)}
        error={quoteError}
      />
      {detail.warnings.map((warning) => (
        <p key={warning} className="text-sm text-muted">{warning}</p>
      ))}
      <div className="grid gap-3 sm:grid-cols-3">
        <Panel>
          <Eyebrow>Reference price</Eyebrow>
          <p className="num mt-2 text-lg">{formatUsd(detail.referencePriceUsd)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Kind kind={detail.demo ? "sample" : detail.referenceSource ? "indicative" : "unavailable"} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {detail.demo || detail.referenceSource === "recorded_sample"
              ? "Recorded sample reference price."
              : detail.referenceSource === "coingecko_coin"
                ? "CoinGecko coin price."
                : detail.referenceSource === "coingecko_onchain"
                  ? "CoinGecko on-chain token price."
                  : "No reference price was returned."}
          </p>
        </Panel>
        <Panel>
          <Eyebrow>FDV</Eyebrow>
          <p className="mt-2 text-xs text-muted">{detail.demo ? "Recorded on-chain figure" : "On-chain"} {formatUsd(detail.fdvOnchainUsd)}</p>
          <p className="text-xs text-muted">{detail.demo ? "Recorded coin figure" : "Coin data"} {formatUsd(detail.fdvCoinUsd)}</p>
          <div className="mt-2"><Kind kind={detail.demo ? "sample" : "indicative"} /></div>
        </Panel>
        <Panel>
          <Eyebrow>24h volume</Eyebrow>
          <p className="num mt-2 text-lg">{formatUsd(detail.volume24hUsd)}</p>
          <p className="mt-2 text-xs text-muted">Token reserve across pools {formatUsd(detail.totalReserveUsd)}. That reserve is the token side, separate from full pool liquidity.</p>
        </Panel>
      </div>
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>Overall label, the worst of the six dimensions</Eyebrow>
            <div className="mt-1 text-sm">{firstRungPending ? <Skeleton className="h-4 w-24" /> : <CategoryText category={overall} />}</div>
          </div>
          <Kind kind={execution.dataKind === "sample" || detail.demo ? "sample" : "observed"} />
        </div>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-muted">How the overall label is set</summary>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            {OVERALL_RULE.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      </Panel>
      <Panel>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">Daily closes</h2>
          <Kind kind={detail.demo ? "sample" : "historical"} />
        </div>
        <p className="mb-2 text-xs text-muted">{detail.ohlcvPoolName || "Deepest pool"} · {detail.ohlcvPoolAddress ? shortMint(detail.ohlcvPoolAddress) : "Pool unavailable"}</p>
        <CloseChart candles={detail.candles} />
      </Panel>
      <Panel>
        <h2 className="text-sm font-medium">Pools</h2>
        <p className="mb-3 text-xs text-muted">Each pool is listed on its own. Total liquidity is the sum, not a single pool.</p>
        <div className="space-y-3">
          {detail.pools.length === 0 ? <p className="text-sm text-muted">No pools returned.</p> : detail.pools.map((pool) => (
            <div key={pool.address}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span>{pool.dex || "DEX unavailable"} · {pool.name || shortMint(pool.address)}</span>
                <span className="num">{formatUsd(pool.liquidityUsd)}</span>
              </div>
              <div className="mt-1 h-1.5 bg-bg">
                <div className="h-1.5 bg-ink" style={{ width: `${Math.min(100, (pool.share ?? 0) * 100)}%` }} />
              </div>
              <p className="num mt-1 text-xs text-muted">Share {pool.share == null ? "Unavailable" : formatPct(pool.share * 100)} · 24h {formatUsd(pool.volume24hUsd)} · Age {pool.ageDays == null ? "Unavailable" : `${pool.ageDays.toFixed(1)} days`}</p>
            </div>
          ))}
        </div>
      </Panel>
      <div className="grid gap-3">
        {dimensions.map((dimension) => dimension.id === "execution" && firstRungPending ? (
          <Panel key={dimension.id}>
            <h2 className="text-sm font-medium">{dimension.title}</h2>
            <div className="mt-2 space-y-2" aria-busy="true" aria-label="Loading the 1x sell quote">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-3/4" />
              <p className="text-xs text-muted">Fetching the 1x sell quote. It is shared with the Exit Simulator and the Position Planner.</p>
            </div>
          </Panel>
        ) : (
          <Panel key={dimension.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-medium">{dimension.title}</h2>
                <p className="mt-1"><CategoryText category={dimension.category} /></p>
              </div>
              <div className="text-right">
                <Kind kind={dimension.dataKind} />
                <div className="mt-1"><Timestamp at={dimension.observedAt} /></div>
              </div>
            </div>
            <p className="num mt-3 text-sm">{dimension.supporting}</p>
            <p className="mt-1 text-sm text-muted">{dimension.explanation}</p>
            <dl className="mt-3 grid gap-2 sm:grid-cols-2">
              {dimension.raw.map((line) => (
                <div key={line.label} className="border border-line px-2 py-1.5">
                  <dt className="text-xs text-muted">{line.label}</dt>
                  <dd className="num text-sm">{line.value}</dd>
                </div>
              ))}
            </dl>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-muted">How this is calculated</summary>
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {dimension.rule.map((line) => <li key={line}>{line}</li>)}
              </ul>
            </details>
          </Panel>
        ))}
      </div>
      <Panel>
        <h2 className="text-sm font-medium">Raw factors</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li><span className="text-muted">Pool age. </span>{detail.notes.poolAge}</li>
          <li><span className="text-muted">Liquidity concentration. </span>{detail.notes.concentration}</li>
          <li><span className="text-muted">Volume consistency. </span>{detail.notes.volume}</li>
          <li><span className="text-muted">Mint authority. </span>{detail.notes.mintAuthority}</li>
          <li><span className="text-muted">Freeze authority. </span>{detail.notes.freezeAuthority}</li>
        </ul>
      </Panel>
    </div>
  );
}
