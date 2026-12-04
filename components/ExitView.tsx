"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { exitLiquidityLimit } from "@/lib/calc/exit-cap";
import { pastTolerance } from "@/lib/calc/tolerance";
import { formatPct, formatPrecise, formatUsd, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { settledExitRungs, type RungState } from "@/lib/quotes/rungs";
import { LadderChart } from "@/components/Charts";
import { usePageToken, useQuotes } from "@/components/state";
import { Eyebrow, Field, inputClass, Kind, Panel, Skeleton, Timestamp } from "@/components/ui";
import type { QuoteRung } from "@/lib/types";

export function ExitView() {
  const params = useSearchParams();
  const mint = params.get("mint");
  const { detail, loading, error } = usePageToken(mint);
  const { sizeUsd, setSizeUsd, tolerancePercent, setTolerancePercent, referenceOverride, setReferenceOverride, ladder, rungs, error: quoteError } = useQuotes();

  if (loading && !detail) return <Skeleton className="h-64" />;
  if (!detail) {
    return (
      <Panel>
        <h1 className="text-xl font-medium">Exit simulator</h1>
        <p className="mt-2 text-sm text-muted">Choose a token on Discover first.</p>
        <Link className="mt-4 inline-block text-sm text-accent" href="/">Go to Discover</Link>
      </Panel>
    );
  }

  const reference = referenceOverride ?? detail.referencePriceUsd;
  const pendingCount = rungs.filter((rung) => rung.status === "pending").length;
  const exitRungs = settledExitRungs(rungs, (rung) => pastTolerance(rung.slippagePercent, rung.adverseImpactPercent, tolerancePercent));
  const limit = exitRungs ? exitLiquidityLimit(exitRungs, tolerancePercent) : null;
  const flag = limit?.firstPastMultiple
    ? `From ${limit.firstPastMultiple}x, the sell quote is past your ${formatPct(tolerancePercent)} slippage tolerance.`
    : limit?.stoppedForMissingQuote
      ? "A later sell quote is missing, so the exit limit stops at the last complete size inside tolerance."
      : limit?.limitUsd != null
        ? "Every quoted sell size is inside your slippage tolerance."
        : quoteError
          ? "The exit limit is unavailable because the sell quotes failed."
          : "The exit limit is waiting on quotes.";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Exit simulator</Eyebrow>
          <h1 className="mt-1 text-xl font-medium">{maskOffensive(detail.symbol) || "Token"} to USDC, and USDC to {maskOffensive(detail.symbol) || "token"}</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">Quotes are point-in-time estimates. Each size is quoted on its own and fills in as it arrives. A line on the chart only connects the quoted sizes. It does not fill in a guarantee.</p>
        </div>
        {ladder ? <Timestamp at={ladder.fetchedAt} prefix="Quote time" /> : <Skeleton className="h-4 w-40" />}
      </header>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Panel>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Position size, USD">
            <input className={inputClass} type="number" min={1} step="1" value={Number.isFinite(sizeUsd) ? sizeUsd : ""} onChange={(event) => setSizeUsd(Number(event.target.value))} />
            <input className="mt-3 w-full accent-[#B8F36B]" type="range" min={100} max={50000} step={100} value={Math.min(Math.max(sizeUsd || 100, 100), 50000)} onChange={(event) => setSizeUsd(Number(event.target.value))} />
            <p className="mt-1 text-xs text-muted">The slider covers 100 to 50,000 USD. The number field accepts other sizes up to 10,000,000 USD.</p>
          </Field>
          <div className="space-y-3">
            <Field label="Slippage tolerance, percent">
              <input className={inputClass} type="number" min={0} max={99} step="0.1" value={tolerancePercent} onChange={(event) => setTolerancePercent(Number(event.target.value))} />
            </Field>
            <Field label="Reference price, USD">
              <input
                className={inputClass}
                type="number"
                min={0}
                step="any"
                value={referenceOverride ?? detail.referencePriceUsd ?? ""}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (event.target.value === "" || next === detail.referencePriceUsd) setReferenceOverride(null);
                  else setReferenceOverride(next);
                }}
              />
            </Field>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          <Kind kind={referenceOverride != null ? "estimated" : detail.referencePriceUsd == null ? "unavailable" : detail.demo ? "sample" : "indicative"} />
          <span>
            {referenceOverride != null
              ? "Your reference price input."
              : detail.demo
                ? "Recorded sample reference price, separate from the quote."
                : "CoinGecko reference price. This is market data, separate from the Jupiter quote."}
          </span>
          <span className="num">About {reference && reference > 0 ? formatPrecise(sizeUsd / reference) : "unavailable"} tokens at that price.</span>
        </div>
      </Panel>
      {quoteError ? <p className="text-sm text-danger">{quoteError}</p> : null}
      <Panel>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Quoted output</h2>
          <Kind kind={ladder?.demo ? "sample" : "live_executable"} />
        </div>
        <p className="mb-3 text-sm">{flag}</p>
        {limit ? (
          <p className="num mb-3 text-sm text-muted">Exit liquidity limit {limit.limitUsd == null ? "Unavailable" : formatUsd(limit.limitUsd)}</p>
        ) : quoteError ? null : (
          <Skeleton className="mb-3 h-4 w-56" />
        )}
        {ladder?.assumption ? <p className="mb-3 text-xs text-muted">{ladder.assumption}</p> : null}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pb-2 font-normal">Size</th>
                <th className="pb-2 font-normal">Sell proceeds</th>
                <th className="pb-2 font-normal">Sell price</th>
                <th className="pb-2 font-normal">Sell slippage</th>
                <th className="pb-2 font-normal">Sell impact</th>
                <th className="pb-2 font-normal">Est. fee</th>
                <th className="pb-2 font-normal">Buy tokens</th>
                <th className="pb-2 font-normal">Buy price</th>
                <th className="pb-2 font-normal">Buy slippage</th>
                <th className="pb-2 font-normal">Label</th>
              </tr>
            </thead>
            <tbody>
              {rungs.map((state) => <RungRow key={state.multiple} state={state} tolerance={tolerancePercent} />)}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 md:hidden">
          {rungs.map((state) => <RungCard key={state.multiple} state={state} tolerance={tolerancePercent} />)}
        </div>
      </Panel>
      <div className="grid gap-3 md:grid-cols-2">
        <Panel>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Sell proceeds</h2>
            <Kind kind={ladder?.demo ? "sample" : "live_executable"} />
          </div>
          <LadderChart rungs={ladder?.rungs ?? []} field="proceeds" pending={pendingCount} sizes={rungs.map((rung) => rung.sizeUsd)} />
          <p className="mt-2 text-xs text-muted">Quoted sizes only. The axis starts at zero.</p>
        </Panel>
        <Panel>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Adverse price impact</h2>
            <Kind kind={detail.demo || ladder?.demo ? "sample" : "estimated"} />
          </div>
          <LadderChart rungs={ladder?.rungs ?? []} field="impact" pending={pendingCount} sizes={rungs.map((rung) => rung.sizeUsd)} />
          <p className="mt-2 text-xs text-muted">
            {detail.demo || ladder?.demo
              ? "Recorded sample impact. It is separate from pool liquidity and from quoted proceeds."
              : "Impact is the Jupiter reading, plotted as quoted with the axis from zero. It is separate from pool liquidity and from quoted proceeds."}
          </p>
          <p className="mt-1 text-xs text-muted">Quoted impact can be flat or noisy across sizes, because Jupiter may route each size through different pools. The values are shown as returned, not smoothed.</p>
        </Panel>
      </div>
      <Panel>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-medium">Pool liquidity</h2>
          <Kind kind={detail.demo ? "sample" : "observed"} />
        </div>
        <p className="mb-3 text-xs text-muted">
          {detail.demo
            ? "Recorded pool reserves. They are separate from the quote and from price impact."
            : "Observed pool reserves. They are not the quote and they are not the price impact."}
        </p>
        <ul className="space-y-2 text-sm">
          {detail.pools.map((pool) => (
            <li key={pool.address} className="flex justify-between gap-3 border-b border-line py-1">
              <span>{pool.dex || "DEX unavailable"} · {pool.name || shortMint(pool.address)}</span>
              <span className="num">{formatUsd(pool.liquidityUsd)}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function labelFor(rung: QuoteRung, tolerance: number) {
  if (!rung.sell) return "Unavailable";
  return pastTolerance(rung.sell.slippageVsReferencePercent, rung.sell.adverseImpactPercent, tolerance) ? "Past tolerance" : "Inside tolerance";
}

function tokens(value: number | null | undefined) {
  return value == null ? "Unavailable" : formatPrecise(value);
}

function sizeLabel(state: RungState) {
  return `${state.multiple}x · ${formatUsd(state.sizeUsd)}`;
}

function RungRow({ state, tolerance }: { state: RungState; tolerance: number }) {
  if (state.status === "pending") {
    return (
      <tr className="border-t border-line" aria-busy="true">
        <td className="num py-2">{sizeLabel(state)}</td>
        <td colSpan={9} className="py-2"><Skeleton className="h-4 w-full" /></td>
      </tr>
    );
  }
  if (state.status === "error") {
    return (
      <tr className="border-t border-line">
        <td className="num py-2">{sizeLabel(state)}</td>
        <td colSpan={8} className="py-2 text-xs text-danger">{state.error}</td>
        <td className="py-2">Unavailable</td>
      </tr>
    );
  }
  const rung = state.rung;
  const past = labelFor(rung, tolerance) === "Past tolerance";
  return (
    <tr className="border-t border-line">
      <td className="num py-2">{sizeLabel(state)}</td>
      <td className="num py-2">{formatUsd(rung.sell?.proceedsUsd ?? null)}{rung.sellError ? <span className="block text-xs text-danger">{rung.sellError}</span> : null}</td>
      <td className="num py-2">{formatUsd(rung.sell?.effectivePriceUsd ?? null)}</td>
      <td className="num py-2">{formatPct(rung.sell?.slippageVsReferencePercent ?? null)}</td>
      <td className="num py-2">{formatPct(rung.sell?.adverseImpactPercent ?? null)}</td>
      <td className="num py-2">{formatUsd(rung.sell?.estimatedFeeUsd ?? null)}</td>
      <td className="num py-2">{tokens(rung.buy?.outputAmount)}{rung.buyError ? <span className="block text-xs text-danger">{rung.buyError}</span> : null}</td>
      <td className="num py-2">{formatUsd(rung.buy?.effectivePriceUsd ?? null)}</td>
      <td className="num py-2">{formatPct(rung.buy?.slippageVsReferencePercent ?? null)}</td>
      <td className={`py-2 ${past ? "text-danger" : ""}`}>{labelFor(rung, tolerance)}</td>
    </tr>
  );
}

function RungCard({ state, tolerance }: { state: RungState; tolerance: number }) {
  if (state.status !== "done") {
    return (
      <article className="border border-line p-3" aria-busy={state.status === "pending"}>
        <h3 className="num text-sm">{sizeLabel(state)}</h3>
        {state.status === "pending" ? <Skeleton className="mt-2 h-8" /> : <p className="mt-2 text-xs text-danger">{state.error}</p>}
      </article>
    );
  }
  const rung = state.rung;
  const past = labelFor(rung, tolerance) === "Past tolerance";
  return (
    <article className="border border-line p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm">{rung.multiple}x · <span className="num">{formatUsd(rung.sizeUsd)}</span></h3>
        <span className={past ? "text-danger" : ""}>{labelFor(rung, tolerance)}</span>
      </div>
      <p className="num mt-2 text-xs text-muted">Sell proceeds {formatUsd(rung.sell?.proceedsUsd ?? null)} · price {formatUsd(rung.sell?.effectivePriceUsd ?? null)} · slippage {formatPct(rung.sell?.slippageVsReferencePercent ?? null)} · impact {formatPct(rung.sell?.adverseImpactPercent ?? null)} · fee {formatUsd(rung.sell?.estimatedFeeUsd ?? null)}</p>
      <p className="num text-xs text-muted">Buy tokens {tokens(rung.buy?.outputAmount)} · price {formatUsd(rung.buy?.effectivePriceUsd ?? null)} · slippage {formatPct(rung.buy?.slippageVsReferencePercent ?? null)}</p>
      {rung.sellError ? <p className="text-xs text-danger">{rung.sellError}</p> : null}
      {rung.buyError ? <p className="text-xs text-danger">{rung.buyError}</p> : null}
    </article>
  );
}
