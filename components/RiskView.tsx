"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buildExecutionDimension } from "@/lib/calc/dimensions";
import { highestCategory, holderCategory, OVERALL_RULE, topShareCategory } from "@/lib/calc/categories";
import { formatPct, formatUsd, formatUsdCompact, formatUsdShort, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { CloseChart } from "@/components/Charts";
import { ExitCapacity } from "@/components/ExitCapacity";
import { usePageToken, useQuotes } from "@/components/state";
import { bindingPercent } from "@/lib/calc/verdict";
import { pastTolerance } from "@/lib/calc/tolerance";
import { quotesForPage } from "@/lib/page-token";
import type { Dimension } from "@/lib/calc/dimensions";
import type { RungState } from "@/lib/quotes/rungs";
import type { TokenDetail } from "@/lib/types";
import { categoryTone, CategoryPill, Eyebrow, Kind, Meter, PageHeader, Panel, PanelHead, Skeleton, Timestamp, TokenAvatar } from "@/components/ui";

export function RiskView() {
  const params = useSearchParams();
  const mint = params.get("mint");
  const { detail, loading, error } = usePageToken(mint);
  const { ladder, rungs, tolerancePercent, sizeUsd, error: quoteError, quotedMint } = useQuotes();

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
        <h1 className="text-xl font-semibold">Risk</h1>
        <p className="mt-2 text-sm text-muted">Search for a token on Discover to load its pools, candles, and authorities.</p>
        <Link className="mt-4 inline-block text-sm text-accent" href="/">Go to Discover</Link>
      </Panel>
    );
  }

  const aligned = quotesForPage(detail.mint, quotedMint, ladder, rungs);
  const shownRungs = aligned.rungs;
  const shownLadder = aligned.ladder;
  const shownError = aligned.ready ? quoteError : null;
  const rung = shownLadder?.rungs.find((item) => item.multiple === 1);
  const firstRungPending = !aligned.ready || (shownRungs.find((item) => item.multiple === 1)?.status === "pending" && !shownError);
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

  const symbol = maskOffensive(detail.symbol) || "Token";
  const topShare = detail.concentration.topShare;
  const top10 = detail.holders.top10Percent;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Risk"
        title={
          <span className="flex items-center gap-3">
            <TokenAvatar symbol={symbol} imageUrl={detail.imageUrl} size={36} />
            <span className="min-w-0">
              {symbol} <span className="font-normal text-muted">· {maskOffensive(detail.name) || "Name unavailable"}</span>
            </span>
          </span>
        }
        description={<p className="num break-all text-xs">{detail.mint}</p>}
        right={
          <>
            {firstRungPending ? <Skeleton className="h-7 w-32" /> : <CategoryPill category={overall} prefix="Overall" />}
            <Timestamp at={detail.fetchedAt} prefix="Fetched" />
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <ExitCapacity
          mint={detail.mint}
          rungs={shownRungs}
          sizeUsd={sizeUsd}
          tolerancePercent={tolerancePercent}
          quotedAt={shownLadder?.fetchedAt ?? null}
          sample={Boolean(shownLadder?.demo || detail.demo)}
          error={shownError}
        />
        <StressList rungs={shownRungs} tolerancePercent={tolerancePercent} sample={Boolean(shownLadder?.demo || detail.demo)} />
      </div>
      {detail.warnings.length ? (
        <div className="space-y-1 rounded-lg border border-warn/40 bg-panel px-4 py-3">
          {detail.warnings.map((warning) => (
            <p key={warning} className="flex gap-2 text-sm text-muted"><span className="text-warn" aria-hidden="true">▲</span>{warning}</p>
          ))}
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Reference price" value={formatUsd(detail.referencePriceUsd)} kind={detail.demo ? "sample" : detail.referenceSource ? "indicative" : "unavailable"}>
          <p className="text-xs leading-5 text-muted">
            {detail.demo || detail.referenceSource === "recorded_sample"
              ? "Recorded sample reference price."
              : detail.referenceSource === "coingecko_coin"
                ? "CoinGecko coin price."
                : detail.referenceSource === "coingecko_onchain"
                  ? "CoinGecko on-chain token price."
                  : "No reference price was returned."}
          </p>
        </Kpi>
        <Kpi label="Listed liquidity" value={formatUsdCompact(detail.concentration.totalUsd == null ? null : Math.round(detail.concentration.totalUsd))} kind={detail.demo ? "sample" : "observed"}>
          <Meter value={topShare == null ? null : topShare * 100} max={100} tone={categoryTone(topShareCategory(topShare)).bar} className="h-1.5" label="Largest pool share" />
          <p className="num mt-2 text-xs text-muted">Largest pool {topShare == null ? "Unavailable" : formatPct(topShare * 100, 1)} of {detail.concentration.poolCount} {detail.concentration.poolCount === 1 ? "pool" : "pools"}</p>
        </Kpi>
        <Kpi label="24h volume" value={formatUsdCompact(detail.volume24hUsd == null ? null : Math.round(detail.volume24hUsd))} kind={detail.demo ? "sample" : "observed"}>
          <div className="h-1.5" aria-hidden="true" />
          <p className="num mt-2 truncate text-xs text-muted" title={`Token reserve across pools ${formatUsd(detail.totalReserveUsd)}. That reserve is the token side, separate from full pool liquidity.`}>
            Token-side reserve {formatUsdShort(detail.totalReserveUsd)}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted">The token side only, not full pool liquidity.</p>
        </Kpi>
        <Kpi label="Top 10 holders" value={top10 == null ? "Unavailable" : formatPct(top10, 1)} kind={detail.demo ? "sample" : top10 == null ? "unavailable" : "observed"}>
          <Meter value={top10} max={100} tone={categoryTone(holderCategory(top10)).bar} className="h-1.5" label="Top 10 holder share" />
          <p className="num mt-2 truncate text-xs text-muted">FDV {detail.demo ? "recorded" : "on-chain"} {formatUsdShort(detail.fdvOnchainUsd)} · coin {formatUsdShort(detail.fdvCoinUsd)}</p>
        </Kpi>
      </div>
      <Panel flush>
        <div className="px-4 pt-4 sm:px-5 sm:pt-5">
          <PanelHead
            eyebrow="Breakdown"
            title="Six risk dimensions"
            right={<Kind kind={execution.dataKind === "sample" || detail.demo ? "sample" : "observed"} />}
          >
            <p className="mt-1 text-xs text-muted">Overall label, the worst of the six dimensions: {firstRungPending ? "waiting on the 1x sell quote" : <CategoryPill category={overall} />}</p>
          </PanelHead>
        </div>
        <div className="hidden grid-cols-[minmax(0,1.1fr)_120px_minmax(0,2.2fr)_150px] gap-4 border-y border-line bg-bg-2 px-5 py-2.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted md:grid">
          <span>Dimension</span>
          <span>Label</span>
          <span>Metric and explanation</span>
          <span className="text-right">Data</span>
        </div>
        <ul className="divide-y divide-line border-t border-line md:border-t-0">
          {dimensions.map((dimension) => (
            <DimensionRow key={dimension.id} dimension={dimension} pending={dimension.id === "execution" && firstRungPending} />
          ))}
        </ul>
        <details className="border-t border-line px-4 py-3 sm:px-5">
          <summary className="cursor-pointer text-xs text-muted hover:text-ink">How the overall label is set</summary>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            {OVERALL_RULE.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHead eyebrow="History" title="Daily closes" right={<Kind kind={detail.demo ? "sample" : "historical"} />}>
            <p className="mt-1 text-xs text-muted">{detail.ohlcvPoolName || "Deepest pool"} · {detail.ohlcvPoolAddress ? shortMint(detail.ohlcvPoolAddress) : "Pool unavailable"}</p>
          </PanelHead>
          <CloseChart candles={detail.candles} />
        </Panel>
        <Panel>
          <PanelHead eyebrow="Depth" title="Pools" right={<Kind kind={detail.demo ? "sample" : "observed"} />}>
            <p className="mt-1 text-xs text-muted">Each pool is listed on its own. Total liquidity is the sum, not a single pool.</p>
          </PanelHead>
          <div className="space-y-3.5">
            {detail.pools.length === 0 ? <p className="text-sm text-muted">No pools returned.</p> : detail.pools.slice(0, 6).map(renderPool)}
            {detail.pools.length > 6 ? (
              <details>
                <summary className="cursor-pointer text-xs text-accent">Show {detail.pools.length - 6} more {detail.pools.length - 6 === 1 ? "pool" : "pools"}</summary>
                <div className="mt-3 space-y-3.5">{detail.pools.slice(6).map(renderPool)}</div>
              </details>
            ) : null}
          </div>
        </Panel>
      </div>
      <Panel>
        <PanelHead eyebrow="Notes" title="Raw factors" />
        <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
          <Factor label="Pool age" text={detail.notes.poolAge} />
          <Factor label="Liquidity concentration" text={detail.notes.concentration} />
          <Factor label="Volume consistency" text={detail.notes.volume} />
          <Factor label="Mint authority" text={detail.notes.mintAuthority} />
          <Factor label="Freeze authority" text={detail.notes.freezeAuthority} />
        </dl>
      </Panel>
    </div>
  );
}

function renderPool(pool: TokenDetail["pools"][number]) {
  return (
    <div key={pool.address}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{pool.dex || "DEX unavailable"} <span className="text-muted">· {maskOffensive(pool.name) || shortMint(pool.address)}</span></span>
        <span className="num shrink-0">{formatUsd(pool.liquidityUsd)}</span>
      </div>
      <Meter value={pool.share == null ? null : pool.share * 100} max={100} tone="bg-ink/60" className="mt-1.5 h-1.5" />
      <p className="num mt-1 text-xs text-muted">Share {pool.share == null ? "Unavailable" : formatPct(pool.share * 100)} · 24h {formatUsd(pool.volume24hUsd)} · Age {pool.ageDays == null ? "Unavailable" : `${pool.ageDays.toFixed(1)} days`}</p>
    </div>
  );
}

function Factor({ label, text }: { label: string; text: string }) {
  return (
    <div className="border-l-2 border-line pl-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 leading-6">{text}</dd>
    </div>
  );
}

function Kpi({ label, value, kind, children }: { label: string; value: string; kind: Dimension["dataKind"]; children?: React.ReactNode }) {
  return (
    <Panel className="flex min-w-0 flex-col">
      <div className="flex items-start justify-between gap-2">
        <Eyebrow>{label}</Eyebrow>
        <Kind kind={kind} />
      </div>
      <p className="num mt-3 break-all text-[22px] font-semibold leading-tight tracking-[-0.01em] sm:text-[26px]">{value}</p>
      <div className="mt-4">{children}</div>
    </Panel>
  );
}

function StressList({ rungs, tolerancePercent, sample }: { rungs: RungState[]; tolerancePercent: number; sample: boolean }) {
  const readings = rungs.map((rung) => {
    const sell = rung.status === "done" ? rung.rung.sell : null;
    const binding = sell ? bindingPercent({ sizeUsd: rung.sizeUsd, slippagePercent: sell.slippageVsReferencePercent, adverseImpactPercent: sell.adverseImpactPercent }) : null;
    return { rung, sell, binding };
  });
  const scale = Math.max(tolerancePercent * 1.25, ...readings.map((item) => item.binding ?? 0), 0.01);
  return (
    <Panel className="h-full">
      <PanelHead eyebrow="Stress test" title="Sell readings by size" right={<Kind kind={sample ? "sample" : "live_executable"} />} />
      <ul className="space-y-3.5">
        {readings.map(({ rung, sell, binding }) => {
          const past = sell ? pastTolerance(sell.slippageVsReferencePercent, sell.adverseImpactPercent, tolerancePercent) : false;
          return (
            <li key={rung.multiple}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span>
                  <span className="font-semibold">{rung.multiple}x</span>
                  <span className="num ml-2 text-xs text-muted">{formatUsdCompact(rung.sizeUsd)}</span>
                </span>
                {rung.status === "pending" ? (
                  <Skeleton className="h-4 w-24" />
                ) : !sell ? (
                  <span className="text-xs text-muted">○ Unavailable</span>
                ) : (
                  <span className={`num text-sm font-medium ${past ? "text-warn" : "text-ink"}`}>
                    {formatPct(binding)} <span className="text-xs font-normal">{past ? "▲ Past" : "● Inside"}</span>
                  </span>
                )}
              </div>
              {rung.status === "pending" ? <Skeleton className="mt-2 h-2" /> : <Meter value={binding} max={scale} tone={past ? "bg-warn" : "bg-ink/70"} marker={tolerancePercent} className="mt-2 h-2" />}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs leading-5 text-muted">The bar is the worse of slippage and price impact. The tick is your {formatPct(tolerancePercent)} tolerance.</p>
    </Panel>
  );
}

function DimensionRow({ dimension, pending }: { dimension: Dimension; pending: boolean }) {
  if (pending) {
    return (
      <li className="grid gap-2 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1.1fr)_120px_minmax(0,2.2fr)_150px] md:gap-4">
        <span className="text-sm font-medium">{dimension.title}</span>
        <Skeleton className="h-6 w-20" />
        <span className="space-y-2" aria-busy="true" aria-label="Loading the 1x sell quote">
          <Skeleton className="h-4 w-3/4" />
          <span className="block text-xs text-muted">Fetching the 1x sell quote. It is shared with the Exit Simulator and the Position Planner.</span>
        </span>
        <span />
      </li>
    );
  }
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none gap-2 px-4 py-4 transition-colors hover:bg-elevated/40 sm:px-5 md:grid-cols-[minmax(0,1.1fr)_120px_minmax(0,2.2fr)_150px] md:gap-4 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center justify-between gap-2 md:block">
            <span className="text-sm font-medium">{dimension.title}</span>
            <span className="md:hidden"><CategoryPill category={dimension.category} /></span>
          </span>
          <span className="hidden md:block"><CategoryPill category={dimension.category} /></span>
          <span className="min-w-0">
            <span className="num block text-sm text-ink">{dimension.supporting}</span>
            <span className="mt-1 block text-sm leading-6 text-muted">{dimension.explanation}</span>
            <span className="mt-2 inline-flex items-center gap-1 text-xs text-accent">
              <span className="transition-transform group-open:rotate-90" aria-hidden="true">›</span>
              How this is calculated
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-2 md:flex-col md:items-end">
            <Kind kind={dimension.dataKind} />
            <Timestamp at={dimension.observedAt} />
          </span>
        </summary>
        <div className="grid gap-4 border-t border-line/70 bg-bg-2 px-4 py-4 sm:px-5 md:grid-cols-2">
          <dl className="grid gap-2 sm:grid-cols-2">
            {dimension.raw.map((line) => (
              <div key={line.label} className="rounded-md border border-line bg-panel px-3 py-2">
                <dt className="text-xs text-muted">{line.label}</dt>
                <dd className="num mt-0.5 text-sm">{line.value}</dd>
              </div>
            ))}
          </dl>
          <ul className="space-y-1.5 text-sm leading-6 text-muted">
            {dimension.rule.map((line) => <li key={line} className="flex gap-2"><span className="text-muted/50" aria-hidden="true">·</span>{line}</li>)}
          </ul>
        </div>
      </details>
    </li>
  );
}
