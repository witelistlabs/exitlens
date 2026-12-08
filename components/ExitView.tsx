"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { exitLiquidityLimit } from "@/lib/calc/exit-cap";
import { pastTolerance } from "@/lib/calc/tolerance";
import { BINDING_LINE } from "@/lib/calc/verdict";
import { ringSegments, sellCostReading, toBps } from "@/lib/calc/costs";
import { formatBps, formatBpsPct, formatPct, formatPrecise, formatQuoteTime, formatUsd, formatUsdCompact, shortMint } from "@/lib/format";
import { positionSizeFromQuery } from "@/lib/page-query";
import { quotesForPage } from "@/lib/page-token";
import { maskOffensive } from "@/lib/moderation";
import { settledExitRungs, type RungState } from "@/lib/quotes/rungs";
import { CostRing, SEGMENT_STYLE, SizeChart, tokensText, UNUSED } from "@/components/Charts";
import { usePageToken, useQuotes } from "@/components/state";
import { Eyebrow, Field, ghostButtonClass, inputClass, Kind, Meter, Panel, PanelHead, Skeleton, Timestamp, TokenAvatar } from "@/components/ui";
import type { QuoteRung, TokenDetail } from "@/lib/types";

const SIZE_PRESETS = [500, 1000, 5000, 10000];
const TOLERANCE_PRESETS = [0.5, 1, 2, 5];

export function ExitView() {
  const params = useSearchParams();
  const mint = params.get("mint");
  const sizeQuery = params.get("size");
  const { detail, loading, error } = usePageToken(mint);
  const { tolerancePercent, ladder, rungs, error: quoteError, setSizeUsd, quotedMint } = useQuotes();
  const [selected, setSelected] = useState(1);
  const [chartMode, setChartMode] = useState<"proceeds" | "impact">("proceeds");

  useEffect(() => {
    const size = positionSizeFromQuery(sizeQuery);
    if (size == null) return;
    setSizeUsd(size);
  }, [sizeQuery, setSizeUsd]);

  if (loading && !detail) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading token">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }
  if (!detail) {
    return (
      <Panel>
        <h1 className="text-xl font-semibold">Exit simulator</h1>
        <p className="mt-2 text-sm text-muted">Choose a token on Discover first.</p>
        <Link className="mt-4 inline-block text-sm text-accent" href="/">Go to Discover</Link>
      </Panel>
    );
  }

  const symbol = maskOffensive(detail.symbol) || "Token";
  const aligned = quotesForPage(detail.mint, quotedMint, ladder, rungs);
  const shownLadder = aligned.ladder;
  const shownRungs = aligned.rungs;
  const shownError = aligned.ready ? quoteError : null;
  const sample = Boolean(detail.demo || shownLadder?.demo);
  const exitRungs = aligned.ready
    ? settledExitRungs(shownRungs, (rung) => pastTolerance(rung.slippagePercent, rung.adverseImpactPercent, tolerancePercent))
    : null;
  const limit = exitRungs ? exitLiquidityLimit(exitRungs, tolerancePercent) : null;
  const flag = limit?.firstPastMultiple
    ? `From ${limit.firstPastMultiple}x, the sell quote is past your ${formatPct(tolerancePercent)} slippage tolerance.`
    : limit?.stoppedForMissingQuote
      ? "A later sell quote is missing, so the exit limit stops at the last complete size inside tolerance."
      : limit?.limitUsd != null
        ? "Every quoted sell size is inside your slippage tolerance."
        : shownError
          ? "The exit limit is unavailable because the sell quotes failed."
          : "The exit limit is waiting on quotes.";

  const current = shownRungs.find((rung) => rung.multiple === selected) ?? shownRungs[0];

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar symbol={symbol} imageUrl={detail.imageUrl} size={34} />
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Exit simulator</p>
            <h1 className="truncate text-xl font-semibold tracking-[-0.01em] sm:text-2xl">{symbol} to USDC exit</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Kind kind={sample ? "sample" : "live_executable"} />
          {shownLadder ? <Timestamp at={shownLadder.fetchedAt} prefix="Quoted" /> : <Skeleton className="h-4 w-36" />}
        </div>
        <p className="w-full text-[13px] leading-5 text-muted">Point-in-time quotes, each size on its own. Not a guarantee of execution.</p>
      </header>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <CostPanel state={current} rungs={shownRungs} selected={selected} onSelect={setSelected} tolerancePercent={tolerancePercent} sample={sample} quoteError={shownError} />
        </div>
        <aside className="self-start lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <OrderPanel detail={detail} symbol={symbol} flag={flag} limitUsd={limit ? limit.limitUsd : undefined} />
        </aside>
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
          <RungPairs rungs={shownRungs} tolerancePercent={tolerancePercent} selected={selected} onSelect={setSelected} sample={sample} />
          <Panel>
            <PanelHead
              eyebrow="Against size"
              title={chartMode === "proceeds" ? "Quoted sell proceeds" : "Sell slippage and price impact"}
              right={
                <div className="inline-flex rounded-md border border-line bg-bg p-0.5" role="tablist" aria-label="Chart">
                  {(["proceeds", "impact"] as const).map((mode) => (
                    <button
                      key={mode}
                      role="tab"
                      aria-selected={chartMode === mode}
                      className={`rounded px-3 py-1.5 text-xs font-medium ${chartMode === mode ? "bg-elevated text-ink" : "text-muted hover:text-ink"}`}
                      onClick={() => setChartMode(mode)}
                    >
                      {mode === "proceeds" ? "Proceeds" : "Impact"}
                    </button>
                  ))}
                </div>
              }
            />
            <div className="hidden sm:block">
              <SizeChart rungs={shownLadder?.rungs ?? []} sizes={shownRungs.map((rung) => ({ multiple: rung.multiple, sizeUsd: rung.sizeUsd }))} mode={chartMode} tolerancePercent={tolerancePercent} selected={selected} onSelect={setSelected} />
            </div>
            <div className="sm:hidden">
              <SizeChart narrow rungs={shownLadder?.rungs ?? []} sizes={shownRungs.map((rung) => ({ multiple: rung.multiple, sizeUsd: rung.sizeUsd }))} mode={chartMode} tolerancePercent={tolerancePercent} selected={selected} onSelect={setSelected} />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
              {chartMode === "proceeds" ? (
                <>
                  <Legend swatch="bar" label="Quoted sell proceeds" />
                  <Legend swatch="dash" label="Size at the reference price" />
                </>
              ) : (
                <>
                  <Legend swatch="square" label="Sell slippage vs reference" />
                  <Legend swatch="dot" label="Jupiter price impact" />
                  <Legend swatch="tolerance" label="Your tolerance" />
                </>
              )}
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">
              {chartMode === "proceeds"
                ? "Quoted sizes only, with the axis from zero. The gap between a bar and the dashed line is the shortfall against the reference price."
                : sample
                  ? "Recorded sample readings, plotted as returned with the axis from zero. They are separate from pool liquidity."
                  : "Impact is the Jupiter reading, plotted as quoted with the axis from zero. Jupiter may route each size through different pools, so readings can be flat or noisy. They are shown as returned, not smoothed."}
            </p>
          </Panel>
          <PoolList detail={detail} />
        </div>
      </div>
      <QuoteTable rungs={shownRungs} tolerancePercent={tolerancePercent} sample={sample} assumption={shownLadder?.assumption ?? null} />
    </div>
  );
}

function Legend({ swatch, label }: { swatch: "bar" | "dash" | "square" | "dot" | "tolerance"; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      {swatch === "bar" ? <span className="h-3 w-2.5 rounded-sm bg-accent" /> : null}
      {swatch === "dash" ? <span className="w-4 border-t border-dashed border-muted" /> : null}
      {swatch === "square" ? <span className="h-2 w-2 rounded-[1px] bg-ink" /> : null}
      {swatch === "dot" ? <span className="h-2 w-2 rounded-full bg-accent" /> : null}
      {swatch === "tolerance" ? <span className="w-4 border-t-2 border-dashed border-warn" /> : null}
      {label}
    </span>
  );
}

function statusOf(rung: QuoteRung, tolerance: number): "inside" | "past" | "unavailable" {
  if (!rung.sell) return "unavailable";
  return pastTolerance(rung.sell.slippageVsReferencePercent, rung.sell.adverseImpactPercent, tolerance) ? "past" : "inside";
}

function StatusTag({ status, short }: { status: "inside" | "past" | "unavailable" | "pending"; short?: boolean }) {
  if (status === "pending") return <span className="text-xs text-muted">Quoting</span>;
  if (status === "unavailable") return <span className="inline-flex items-center gap-1.5 text-xs text-muted"><span aria-hidden="true">○</span>Unavailable</span>;
  if (status === "past") {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-warn/50 px-1.5 py-0.5 text-xs font-medium text-warn">
        <span aria-hidden="true">▲</span>{short ? "Past" : "Past tolerance"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-line px-1.5 py-0.5 text-xs font-medium text-ink">
      <span aria-hidden="true" className="text-muted">●</span>{short ? "Inside" : "Inside tolerance"}
    </span>
  );
}

function RungTabs({ rungs, selected, onSelect, tolerancePercent }: { rungs: RungState[]; selected: number; onSelect: (multiple: number) => void; tolerancePercent: number }) {
  return (
    <div className="grid grid-cols-4 gap-1 rounded-md border border-line bg-bg p-1" role="tablist" aria-label="Quoted size">
      {rungs.map((rung) => {
        const active = rung.multiple === selected;
        const status = rung.status === "pending" ? "pending" : rung.status === "error" ? "unavailable" : statusOf(rung.rung, tolerancePercent);
        return (
          <button
            key={rung.multiple}
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(rung.multiple)}
            className={`relative rounded px-2 py-2 text-left transition-colors ${active ? "bg-elevated" : "hover:bg-panel"}`}
          >
            <span className={`block text-sm font-semibold ${active ? "text-ink" : "text-muted"}`}>{rung.multiple}x</span>
            <span className="num block text-[11px] text-muted">{formatUsdCompact(rung.sizeUsd)}</span>
            <span
              className={`absolute right-2 top-2 h-1.5 w-1.5 rounded-full ${status === "past" ? "bg-warn" : status === "inside" ? "bg-ink/50" : status === "pending" ? "animate-pulse bg-line" : "bg-line"}`}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );
}

function CostPanel({
  state,
  rungs,
  selected,
  onSelect,
  tolerancePercent,
  sample,
  quoteError,
}: {
  state: RungState | undefined;
  rungs: RungState[];
  selected: number;
  onSelect: (multiple: number) => void;
  tolerancePercent: number;
  sample: boolean;
  quoteError: string | null;
}) {
  const toleranceBps = toBps(tolerancePercent) ?? 0;
  const pending = !state || state.status === "pending";
  const sell = state?.status === "done" ? state.rung.sell : null;
  const reading = sellCostReading({
    sizeUsd: state?.sizeUsd ?? 0,
    proceedsUsd: sell?.proceedsUsd,
    slippagePercent: sell?.slippageVsReferencePercent,
    adverseImpactPercent: sell?.adverseImpactPercent,
    feeBps: sell?.feeBps,
  });
  const segments = ringSegments(reading);
  const past = reading.bindingBps != null && reading.bindingBps > toleranceBps;
  const status = pending ? "pending" : state?.status === "error" || !sell ? "unavailable" : statusOf(state.rung, tolerancePercent);
  const scale = Math.max(toleranceBps * 1.25, reading.slippageBps ?? 0, reading.impactBps ?? 0, reading.feeBps ?? 0, 1);
  const stateError = state?.status === "error" ? state.error : state?.status === "done" ? state.rung.sellError : null;

  return (
    <Panel flush>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <Eyebrow>Total exit cost</Eyebrow>
          <p className="num mt-0.5 truncate text-sm font-medium">
            Sell {state ? `${state.multiple}x · ${formatUsdCompact(state.sizeUsd)}` : "size"}{sell?.inputAmount != null ? ` · ${tokensText(sell.inputAmount)} tokens` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusTag status={status} />
          <Kind kind={sample ? "sample" : "live_executable"} />
        </div>
      </div>
      <div className="grid gap-4 p-4 sm:gap-6 sm:p-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center md:flex-col md:items-start">
          <span className="sm:hidden"><CostRing segments={segments} bindingBps={reading.bindingBps} toleranceBps={toleranceBps} pending={pending} size={156} /></span>
          <span className="hidden sm:block"><CostRing segments={segments} bindingBps={reading.bindingBps} toleranceBps={toleranceBps} pending={pending} size={204} /></span>
          <ul className="w-full self-stretch space-y-1.5 text-[11px] text-muted sm:w-auto sm:self-center md:w-[220px] md:self-start">
            {segments.filter((segment) => segment.bps > 0).map(({ id, bps }) => (
              <li key={id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: past ? SEGMENT_STYLE[id].past : SEGMENT_STYLE[id].colour }} aria-hidden="true" />
                  {id === "gap" ? "Reference gap" : SEGMENT_STYLE[id].label.replace("Jupiter price ", "Price ")}
                </span>
                <span className="num shrink-0 whitespace-nowrap text-ink">{pending ? "" : <BpsFigure value={bps} />}</span>
              </li>
            ))}
            {!pending && reading.bindingBps != null && toleranceBps - Math.max(reading.bindingBps, 0) > 0.05 ? (
              <li className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: UNUSED }} aria-hidden="true" />Unused tolerance</span>
                <span className="num shrink-0 whitespace-nowrap text-ink"><BpsFigure value={toleranceBps - Math.max(reading.bindingBps, 0)} /></span>
              </li>
            ) : null}
          </ul>
        </div>
        <div className="min-w-0 space-y-5">
          <RungTabs rungs={rungs} selected={selected} onSelect={onSelect} tolerancePercent={tolerancePercent} />
          {pending ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading this sell quote">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : !sell ? (
            <p className="text-sm text-muted">{stateError || quoteError || "The sell quote for this size is unavailable."}</p>
          ) : (
            <div className="space-y-3">
              <ComponentBar label="Slippage vs reference" value={reading.slippageBps} scale={scale} toleranceBps={toleranceBps} binding={reading.bindingBps === reading.slippageBps} />
              <ComponentBar label="Jupiter price impact" value={reading.impactBps} scale={scale} toleranceBps={toleranceBps} binding={reading.bindingBps === reading.impactBps && reading.impactBps !== reading.slippageBps} />
              <ComponentBar label="Quote fee" value={reading.feeBps} scale={scale} note="Shown as reported. It is not checked against tolerance." />
            </div>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-line sm:grid-cols-4">
        <CellStat label="Quoted proceeds" value={pending ? null : formatUsd(sell?.proceedsUsd ?? null)} />
        <CellStat label="Shortfall vs reference" value={pending ? null : reading.shortfallUsd == null ? "Unavailable" : reading.shortfallUsd < 0 ? `${formatUsd(-reading.shortfallUsd)} above` : formatUsd(reading.shortfallUsd)} />
        <CellStat label="Effective sell price" value={pending ? null : formatUsd(sell?.effectivePriceUsd ?? null)} />
        <CellStat label="Minimum output" value={pending ? null : sell?.minimumOutput == null ? "Unavailable" : formatUsd(sell.minimumOutput)} />
      </dl>
      <p className="border-t border-line px-4 py-3 text-xs leading-5 text-muted sm:px-5">
        {BINDING_LINE} The total is the binding reading, the worse of slippage and price impact, against your {formatPct(tolerancePercent)} tolerance. The ring splits that total, so it is never double counted: price impact first, then the quoted fee, then the rest of the gap to the reference. Parts with no share of the total are left out of the ring. The bars above show each raw reading in full. {sample ? "Recorded sample quote, not live Jupiter output." : `Executable Jupiter quote at ${formatQuoteTime(sell?.fetchedAt ?? null)}, a point-in-time estimate, not a guarantee of execution.`}
      </p>
    </Panel>
  );
}

function CellStat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="border-line px-4 py-3 sm:px-5 [&:not(:last-child)]:border-r max-sm:[&:nth-child(2)]:border-r-0 max-sm:[&:nth-child(-n+2)]:border-b">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1 text-[15px] font-medium">{value ?? <Skeleton className="mt-1 h-4 w-20" />}</dd>
    </div>
  );
}

/** Basis points as the main figure, with the percent equivalent in muted text. */
function BpsFigure({ value }: { value: number | null | undefined }) {
  if (value == null || !Number.isFinite(value)) return <>{formatBps(value)}</>;
  return (
    <>
      {formatBps(value)}
      <span className="text-[0.9em] font-normal text-muted"> ({formatBpsPct(value)})</span>
    </>
  );
}

function ComponentBar({ label, value, scale, toleranceBps, binding, note }: { label: string; value: number | null; scale: number; toleranceBps?: number; binding?: boolean; note?: string }) {
  const past = toleranceBps != null && value != null && value > toleranceBps;
  const tone = past ? "bg-warn" : binding ? "bg-ink" : "bg-ink/60";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 text-muted">
          {label}
          {binding ? <span className="ml-2 whitespace-nowrap rounded border border-line px-1 py-px text-[10px] uppercase tracking-[0.08em] text-ink">Binding</span> : null}
        </span>
        <span className={`num shrink-0 whitespace-nowrap font-medium ${past ? "text-warn" : "text-ink"}`}>
          <BpsFigure value={value} />
          {past ? <span className="ml-1.5 text-xs" aria-label="past tolerance">▲</span> : null}
        </span>
      </div>
      <Meter value={value == null ? null : Math.max(0, value)} max={scale} tone={tone} marker={toleranceBps} className="h-2" />
      {note ? <p className="mt-1 text-[11px] text-muted">{note}</p> : null}
    </div>
  );
}

function RungPairs({ rungs, tolerancePercent, selected, onSelect, sample }: { rungs: RungState[]; tolerancePercent: number; selected: number; onSelect: (multiple: number) => void; sample: boolean }) {
  const toleranceBps = toBps(tolerancePercent) ?? 0;
  const values = rungs.flatMap((rung) =>
    rung.status === "done"
      ? [toBps(rung.rung.sell?.slippageVsReferencePercent) ?? 0, toBps(rung.rung.sell?.adverseImpactPercent) ?? 0, toBps(rung.rung.buy?.slippageVsReferencePercent) ?? 0]
      : [],
  );
  const scale = Math.max(toleranceBps * 1.25, ...values.map(Math.abs), 1);
  return (
    <Panel>
      <PanelHead eyebrow="Stress ladder" title="Sell and buy at 1x, 2x, 5x and 10x" right={<Kind kind={sample ? "sample" : "live_executable"} />} />
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-2"><span className="h-2 w-4 rounded-sm bg-ink/70" />Sell slippage, token to USDC</span>
        <span className="inline-flex items-center gap-2"><span className="h-2 w-4 rounded-sm border border-muted bg-transparent" />Buy slippage, USDC to token</span>
        <span className="inline-flex items-center gap-2"><span className="h-3 w-[2px] bg-ink/80" />Tolerance {formatBps(toleranceBps)}</span>
      </div>
      <ul className="divide-y divide-line">
        {rungs.map((rung) => {
          const active = rung.multiple === selected;
          const sell = rung.status === "done" ? rung.rung.sell : null;
          const buy = rung.status === "done" ? rung.rung.buy : null;
          const sellBps = toBps(sell?.slippageVsReferencePercent);
          const buyBps = toBps(buy?.slippageVsReferencePercent);
          const status = rung.status === "pending" ? "pending" : rung.status === "error" ? "unavailable" : statusOf(rung.rung, tolerancePercent);
          return (
            <li key={rung.multiple}>
              <button className={`grid w-full grid-cols-[64px_minmax(0,1fr)] items-center gap-3 rounded-md px-2 py-3 text-left transition-colors sm:grid-cols-[88px_minmax(0,1fr)_128px] ${active ? "bg-elevated/70" : "hover:bg-elevated/40"}`} onClick={() => onSelect(rung.multiple)} aria-pressed={active}>
                <span>
                  <span className="block text-sm font-semibold">{rung.multiple}x</span>
                  <span className="num block text-xs text-muted">{formatUsdCompact(rung.sizeUsd)}</span>
                </span>
                {rung.status === "pending" ? (
                  <span className="space-y-2" aria-busy="true"><Skeleton className="h-2.5 w-full" /><Skeleton className="h-2.5 w-4/5" /></span>
                ) : rung.status === "error" ? (
                  <span className="text-xs text-danger">{rung.error}</span>
                ) : (
                  <span className="space-y-2">
                    <PairBar value={sellBps} scale={scale} toleranceBps={toleranceBps} kind="sell" error={rung.rung.sellError} />
                    <PairBar value={buyBps} scale={scale} toleranceBps={toleranceBps} kind="buy" error={rung.rung.buyError} />
                  </span>
                )}
                <span className="col-span-2 flex justify-end sm:col-span-1"><StatusTag status={status} /></span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs leading-5 text-muted">Tolerance is checked on the sell side, against the worse of slippage and price impact. A negative reading means the quote was better than the reference price.</p>
    </Panel>
  );
}

function PairBar({ value, scale, toleranceBps, kind, error }: { value: number | null; scale: number; toleranceBps: number; kind: "sell" | "buy"; error: string | null }) {
  const width = value == null ? 0 : Math.min(100, (Math.abs(value) / scale) * 100);
  const markerAt = Math.min(100, (toleranceBps / scale) * 100);
  const past = kind === "sell" && value != null && value > toleranceBps;
  const fill = kind === "sell" ? (past ? "bg-warn" : "bg-ink/70") : "border border-muted";
  return (
    <span className="grid grid-cols-[minmax(0,1fr)_76px] items-center gap-3">
      <span className="relative block h-2.5 rounded-sm bg-bg">
        {value != null ? <span className={`absolute inset-y-0 left-0 block rounded-sm ${fill} ${value < 0 ? "opacity-50" : ""}`} style={{ width: `${Math.max(width, 0.8)}%` }} /> : null}
        <span className="absolute -inset-y-1 block w-[2px] rounded bg-ink/80" style={{ left: `calc(${markerAt}% - 1px)` }} aria-hidden="true" />
      </span>
      <span className={`num text-right text-xs ${past ? "font-medium text-warn" : "text-ink"}`}>
        <span className="sr-only">{kind === "sell" ? "Sell slippage" : "Buy slippage"} </span>
        {value == null ? (error ? "Failed" : "n/a") : formatBps(value)}
      </span>
    </span>
  );
}

function QuoteTable({ rungs, tolerancePercent, sample, assumption }: { rungs: RungState[]; tolerancePercent: number; sample: boolean; assumption: string | null }) {
  return (
    <Panel flush>
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <PanelHead eyebrow="Breakdown" title="Quoted output at every size" right={<Kind kind={sample ? "sample" : "live_executable"} />}>
          {assumption ? <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">{assumption}</p> : null}
        </PanelHead>
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[680px] text-left text-[13px]">
          <thead className="border-y border-line bg-bg-2 text-[11px] uppercase tracking-[0.08em] text-muted">
            <tr>
              <th className="py-2.5 pl-5 pr-3 font-medium">Size</th>
              <th className="px-2 py-2.5 text-right font-medium">Sell proceeds</th>
              <th className="px-2 py-2.5 text-right font-medium">Sell price</th>
              <th className="px-2 py-2.5 text-right font-medium">Slippage</th>
              <th className="px-2 py-2.5 text-right font-medium">Impact</th>
              <th className="px-2 py-2.5 text-right font-medium">Fee</th>
              <th className="px-2 py-2.5 text-right font-medium">Buy tokens</th>
              <th className="px-2 py-2.5 text-right font-medium">Buy price</th>
              <th className="px-2 py-2.5 text-right font-medium">Buy slippage</th>
              <th className="py-2.5 pl-2 pr-5 font-medium">Tolerance</th>
            </tr>
          </thead>
          <tbody>
            {rungs.map((state) => <RungRow key={state.multiple} state={state} tolerance={tolerancePercent} />)}
          </tbody>
        </table>
      </div>
      <div className="space-y-2 p-3 md:hidden">
        {rungs.map((state) => <RungCard key={state.multiple} state={state} tolerance={tolerancePercent} />)}
      </div>
    </Panel>
  );
}

function sizeLabel(state: RungState) {
  return `${state.multiple}x · ${formatUsd(state.sizeUsd)}`;
}

function RungRow({ state, tolerance }: { state: RungState; tolerance: number }) {
  if (state.status === "pending") {
    return (
      <tr className="border-b border-line/70 last:border-b-0" aria-busy="true">
        <td className="num py-3 pl-5 pr-3">{sizeLabel(state)}</td>
        <td colSpan={9} className="py-3 pr-5"><Skeleton className="h-4 w-full" /></td>
      </tr>
    );
  }
  if (state.status === "error") {
    return (
      <tr className="border-b border-line/70 last:border-b-0">
        <td className="num py-3 pl-5 pr-3">{sizeLabel(state)}</td>
        <td colSpan={8} className="px-3 py-3 text-xs text-danger">{state.error}</td>
        <td className="py-3 pl-3 pr-5"><StatusTag status="unavailable" /></td>
      </tr>
    );
  }
  const rung = state.rung;
  return (
    <tr className="border-b border-line/70 last:border-b-0">
      <td className="num py-3 pl-5 pr-2"><span className="block font-semibold">{state.multiple}x</span><span className="block text-xs text-muted">{formatUsdCompact(state.sizeUsd)}</span></td>
      <td className="num px-2 py-3 text-right">{formatUsd(rung.sell?.proceedsUsd ?? null)}{rung.sellError ? <span className="block text-xs text-danger">{rung.sellError}</span> : null}</td>
      <td className="num px-2 py-3 text-right">{formatUsd(rung.sell?.effectivePriceUsd ?? null)}</td>
      <td className="num px-2 py-3 text-right">{formatPct(rung.sell?.slippageVsReferencePercent ?? null)}</td>
      <td className="num px-2 py-3 text-right">{formatPct(rung.sell?.adverseImpactPercent ?? null)}</td>
      <td className="num px-2 py-3 text-right">{formatUsd(rung.sell?.estimatedFeeUsd ?? null)}</td>
      <td className="num px-2 py-3 text-right">{tokensText(rung.buy?.outputAmount)}{rung.buyError ? <span className="block text-xs text-danger">{rung.buyError}</span> : null}</td>
      <td className="num px-2 py-3 text-right">{formatUsd(rung.buy?.effectivePriceUsd ?? null)}</td>
      <td className="num px-2 py-3 text-right">{formatPct(rung.buy?.slippageVsReferencePercent ?? null)}</td>
      <td className="py-3 pl-2 pr-5"><StatusTag status={statusOf(rung, tolerance)} short /></td>
    </tr>
  );
}

function RungCard({ state, tolerance }: { state: RungState; tolerance: number }) {
  if (state.status !== "done") {
    return (
      <article className="rounded-md border border-line bg-bg-2 p-3" aria-busy={state.status === "pending"}>
        <h3 className="num text-sm font-medium">{sizeLabel(state)}</h3>
        {state.status === "pending" ? <Skeleton className="mt-2 h-8" /> : <p className="mt-2 text-xs text-danger">{state.error}</p>}
      </article>
    );
  }
  const rung = state.rung;
  return (
    <article className="rounded-md border border-line bg-bg-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="num text-sm font-medium">{sizeLabel(state)}</h3>
        <StatusTag status={statusOf(rung, tolerance)} />
      </div>
      <dl className="num mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <MiniStat label="Sell proceeds" value={formatUsd(rung.sell?.proceedsUsd ?? null)} />
        <MiniStat label="Sell price" value={formatUsd(rung.sell?.effectivePriceUsd ?? null)} />
        <MiniStat label="Sell slippage" value={formatPct(rung.sell?.slippageVsReferencePercent ?? null)} />
        <MiniStat label="Sell impact" value={formatPct(rung.sell?.adverseImpactPercent ?? null)} />
        <MiniStat label="Est. fee" value={formatUsd(rung.sell?.estimatedFeeUsd ?? null)} />
        <MiniStat label="Buy tokens" value={tokensText(rung.buy?.outputAmount)} />
        <MiniStat label="Buy price" value={formatUsd(rung.buy?.effectivePriceUsd ?? null)} />
        <MiniStat label="Buy slippage" value={formatPct(rung.buy?.slippageVsReferencePercent ?? null)} />
      </dl>
      {rung.sellError ? <p className="mt-2 text-xs text-danger">{rung.sellError}</p> : null}
      {rung.buyError ? <p className="mt-1 text-xs text-danger">{rung.buyError}</p> : null}
    </article>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

function PoolList({ detail }: { detail: TokenDetail }) {
  return (
    <Panel>
      <PanelHead eyebrow="Depth" title="Pool liquidity" right={<Kind kind={detail.demo ? "sample" : "observed"} />}>
        <p className="mt-1 text-xs text-muted">
          {detail.demo
            ? "Recorded pool reserves. They are separate from the quote and from price impact."
            : "Observed pool reserves. They are not the quote and they are not the price impact."}
        </p>
      </PanelHead>
      <PoolRows pools={detail.pools.slice(0, POOLS_SHOWN)} />
      {detail.pools.length > POOLS_SHOWN ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-accent">Show {detail.pools.length - POOLS_SHOWN} more {detail.pools.length - POOLS_SHOWN === 1 ? "pool" : "pools"}</summary>
          <div className="mt-3"><PoolRows pools={detail.pools.slice(POOLS_SHOWN)} /></div>
        </details>
      ) : null}
    </Panel>
  );
}

const POOLS_SHOWN = 6;

function PoolRows({ pools }: { pools: TokenDetail["pools"] }) {
  return (
    <ul className="space-y-3">
      {pools.map((pool) => (
        <li key={pool.address}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{pool.dex || "DEX unavailable"} <span className="text-muted">· {maskOffensive(pool.name) || shortMint(pool.address)}</span></span>
            <span className="num shrink-0">{formatUsd(pool.liquidityUsd)} <span className="text-xs text-muted">{pool.share == null ? "" : formatPct(pool.share * 100, 1)}</span></span>
          </div>
          <Meter value={pool.share == null ? null : pool.share * 100} max={100} tone="bg-ink/60" className="mt-1.5 h-1.5" />
        </li>
      ))}
    </ul>
  );
}

function OrderPanel({ detail, symbol, flag, limitUsd }: { detail: TokenDetail; symbol: string; flag: string; limitUsd: number | null | undefined }) {
  const { sizeUsd, setSizeUsd, tolerancePercent, setTolerancePercent, referenceOverride, setReferenceOverride, ladder, rungs, refresh, loading, quotedMint } = useQuotes();
  const override = quotedMint === detail.mint ? referenceOverride : null;
  const reference = override ?? detail.referencePriceUsd;
  const aligned = quotesForPage(detail.mint, quotedMint, ladder, rungs);
  const first = aligned.rungs.find((rung) => rung.multiple === 1);
  const proceeds = first?.status === "done" ? first.rung.sell?.proceedsUsd ?? null : null;
  const quoteWaiting = !aligned.ready || first?.status === "pending";
  const referenceKind = override != null ? "estimated" : detail.referencePriceUsd == null ? "unavailable" : detail.demo ? "sample" : "indicative";

  return (
    <Panel flush>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div>
          <Eyebrow>Simulated exit</Eyebrow>
          <p className="mt-1 text-[15px] font-medium">Your size and tolerance</p>
        </div>
        <Kind kind="simulated" />
      </div>
      <div className="space-y-5 p-4 sm:p-5">
        <div className="rounded-md border border-line bg-bg-2">
          <div className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className="text-xs text-muted">You exit</span>
            <span className="num flex items-center gap-2 text-sm font-medium">{reference && reference > 0 ? formatPrecise(sizeUsd / reference) : "Unavailable"} <span className="text-muted">{symbol}</span></span>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2.5">
            <span className="text-xs text-muted">Quoted to receive</span>
            <span className="num flex items-center gap-2 text-sm font-medium">{quoteWaiting ? <Skeleton className="h-4 w-20" /> : formatUsd(proceeds)} <span className="text-muted">USDC</span></span>
          </div>
        </div>
        <Field label="Position size, USD" hint="The slider covers 100 to 50,000 USD. The number field accepts other sizes up to 10,000,000 USD.">
          <input className={inputClass} type="number" min={1} step="1" value={Number.isFinite(sizeUsd) ? sizeUsd : ""} onChange={(event) => setSizeUsd(Number(event.target.value))} />
          <input className="mt-3 w-full accent-[#B8F36B]" type="range" min={100} max={50000} step={100} value={Math.min(Math.max(sizeUsd || 100, 100), 50000)} onChange={(event) => setSizeUsd(Number(event.target.value))} aria-label="Position size slider" />
          <span className="mt-2 grid grid-cols-4 gap-1.5">
            {SIZE_PRESETS.map((preset) => (
              <button key={preset} type="button" onClick={() => setSizeUsd(preset)} className={`num rounded border px-2 py-1.5 text-xs ${sizeUsd === preset ? "border-accent/60 text-accent" : "border-line text-muted hover:text-ink"}`}>
                {formatUsdCompact(preset)}
              </button>
            ))}
          </span>
        </Field>
        <Field label="Slippage tolerance, percent">
          <input className={inputClass} type="number" min={0} max={99} step="0.1" value={tolerancePercent} onChange={(event) => setTolerancePercent(Number(event.target.value))} />
          <span className="mt-2 grid grid-cols-4 gap-1.5">
            {TOLERANCE_PRESETS.map((preset) => (
              <button key={preset} type="button" onClick={() => setTolerancePercent(preset)} className={`num rounded border px-2 py-1.5 text-xs ${tolerancePercent === preset ? "border-accent/60 text-accent" : "border-line text-muted hover:text-ink"}`}>
                {formatPct(preset, preset < 1 ? 1 : 0)}
              </button>
            ))}
          </span>
        </Field>
        <Field label="Reference price, USD">
          <input
            className={inputClass}
            type="number"
            min={0}
            step="any"
            value={override ?? detail.referencePriceUsd ?? ""}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (event.target.value === "" || next === detail.referencePriceUsd) setReferenceOverride(null);
              else setReferenceOverride(next);
            }}
          />
          <span className="mt-2 flex flex-wrap items-center gap-2 text-xs leading-5 text-muted">
            <Kind kind={referenceKind} />
            <span>
              {override != null
                ? "Your reference price input."
                : detail.demo
                  ? "Recorded sample reference price, separate from the quote."
                  : "Indicative CoinGecko reference price. This is market data, separate from the executable Jupiter quote."}
            </span>
          </span>
        </Field>
        <div className="rounded-md border border-line bg-bg-2 p-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs text-muted">Exit liquidity limit</span>
            <span className="num text-[17px] font-semibold">{limitUsd === undefined ? <Skeleton className="h-5 w-24" /> : limitUsd == null ? "Unavailable" : formatUsd(limitUsd)}</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted">{flag}</p>
        </div>
        <div className="flex items-center justify-between gap-3">
          {aligned.ladder ? <Timestamp at={aligned.ladder.fetchedAt} prefix="Quoted" /> : <span className="text-xs text-muted">Waiting on quotes</span>}
          <button type="button" className={`${ghostButtonClass} whitespace-nowrap`} onClick={refresh} disabled={loading}>
            {loading ? "Quoting" : "Refresh quotes"}
          </button>
        </div>
        <p className="border-t border-line pt-4 text-xs leading-5 text-muted">A simulation only. ExitLens does not send a swap and does not move mainnet funds.</p>
      </div>
    </Panel>
  );
}
