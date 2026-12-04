"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { exitLiquidityLimit } from "@/lib/calc/exit-cap";
import { pastTolerance } from "@/lib/calc/tolerance";
import { formatPct, formatUsd, shortMint } from "@/lib/format";
import { LadderChart } from "@/components/Charts";
import { useQuotes, useToken } from "@/components/state";
import { Eyebrow, Field, inputClass, Kind, Panel, Skeleton, Timestamp } from "@/components/ui";
import type { QuoteRung } from "@/lib/types";

export function ExitView() {
  const params = useSearchParams();
  const mint = params.get("mint");
  const { detail, loading, error, load } = useToken();
  const { sizeUsd, setSizeUsd, tolerancePercent, setTolerancePercent, referenceOverride, setReferenceOverride, ladder, loading: quotesLoading, error: quoteError } = useQuotes();

  useEffect(() => {
    if (mint) void load(mint);
  }, [mint, load]);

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
  const limit = ladder
    ? exitLiquidityLimit(
        ladder.rungs.map((rung) => ({
          multiple: rung.multiple,
          sizeUsd: rung.sizeUsd,
          available: Boolean(rung.sell),
          slippagePercent: rung.sell?.slippageVsReferencePercent ?? null,
          adverseImpactPercent: rung.sell?.adverseImpactPercent ?? null,
        })),
        tolerancePercent,
      )
    : null;
  const flag = limit?.firstPastMultiple
    ? `From ${limit.firstPastMultiple}x, the sell quote is past your ${formatPct(tolerancePercent)} slippage tolerance.`
    : limit?.stoppedForMissingQuote
      ? "A later sell quote is missing, so the exit limit stops at the last complete size inside tolerance."
      : limit?.limitUsd != null
        ? "Every quoted sell size is inside your slippage tolerance."
        : "The exit limit is waiting on quotes.";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Exit simulator</Eyebrow>
          <h1 className="mt-1 text-xl font-medium">{detail.symbol || "Token"} to USDC, and USDC to {detail.symbol || "token"}</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">Quotes are point-in-time estimates. A line on the chart only connects the four quoted sizes. It does not fill in a guarantee.</p>
        </div>
        <Timestamp at={ladder?.fetchedAt ?? detail.fetchedAt} prefix="Quote time" />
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
          <span className="num">About {reference && reference > 0 ? (sizeUsd / reference).toLocaleString("en-GB", { maximumFractionDigits: 4 }) : "unavailable"} tokens at that price.</span>
        </div>
      </Panel>
      {quoteError ? <p className="text-sm text-danger">{quoteError}</p> : null}
      {quotesLoading && !ladder ? <Skeleton className="h-40" /> : null}
      {quotesLoading && ladder ? <p className="text-xs text-muted">Updating quotes. The figures below stay on the previous response until the new one arrives.</p> : null}
      <Panel>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Quoted output</h2>
          <Kind kind={ladder?.demo ? "sample" : "live_executable"} />
        </div>
        <p className="mb-3 text-sm">{flag}</p>
        {limit ? <p className="num mb-3 text-sm text-muted">Exit liquidity limit {limit.limitUsd == null ? "Unavailable" : formatUsd(limit.limitUsd)}</p> : null}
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
              {ladder?.rungs.map((rung) => <RungRow key={rung.multiple} rung={rung} tolerance={tolerancePercent} />)}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 md:hidden">
          {ladder?.rungs.map((rung) => <RungCard key={rung.multiple} rung={rung} tolerance={tolerancePercent} />)}
        </div>
      </Panel>
      <div className="grid gap-3 md:grid-cols-2">
        <Panel>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Sell proceeds</h2>
            <Kind kind={ladder?.demo ? "sample" : "live_executable"} />
          </div>
          <LadderChart rungs={ladder?.rungs ?? []} field="proceeds" />
          <p className="mt-2 text-xs text-muted">Four quoted sizes only.</p>
        </Panel>
        <Panel>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Adverse price impact</h2>
            <Kind kind={detail.demo || ladder?.demo ? "sample" : "estimated"} />
          </div>
          <LadderChart rungs={ladder?.rungs ?? []} field="impact" />
          <p className="mt-2 text-xs text-muted">
            {detail.demo || ladder?.demo
              ? "Recorded sample impact. It is separate from pool liquidity and from quoted proceeds."
              : "Impact is the Jupiter reading. It is separate from pool liquidity and from quoted proceeds."}
          </p>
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

function RungRow({ rung, tolerance }: { rung: QuoteRung; tolerance: number }) {
  const past = labelFor(rung, tolerance) === "Past tolerance";
  return (
    <tr className="border-t border-line">
      <td className="num py-2">{rung.multiple}x · {formatUsd(rung.sizeUsd)}</td>
      <td className="num py-2">{formatUsd(rung.sell?.proceedsUsd ?? null)}{rung.sellError ? <span className="block text-xs text-danger">{rung.sellError}</span> : null}</td>
      <td className="num py-2">{formatUsd(rung.sell?.effectivePriceUsd ?? null)}</td>
      <td className="num py-2">{formatPct(rung.sell?.slippageVsReferencePercent ?? null)}</td>
      <td className="num py-2">{formatPct(rung.sell?.adverseImpactPercent ?? null)}</td>
      <td className="num py-2">{formatUsd(rung.sell?.estimatedFeeUsd ?? null)}</td>
      <td className="num py-2">{rung.buy?.outputAmount == null ? "Unavailable" : rung.buy.outputAmount.toLocaleString("en-GB", { maximumFractionDigits: 4 })}</td>
      <td className="num py-2">{formatUsd(rung.buy?.effectivePriceUsd ?? null)}</td>
      <td className="num py-2">{formatPct(rung.buy?.slippageVsReferencePercent ?? null)}</td>
      <td className={`py-2 ${past ? "text-danger" : ""}`}>{labelFor(rung, tolerance)}</td>
    </tr>
  );
}

function RungCard({ rung, tolerance }: { rung: QuoteRung; tolerance: number }) {
  const past = labelFor(rung, tolerance) === "Past tolerance";
  return (
    <article className="border border-line p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm">{rung.multiple}x · <span className="num">{formatUsd(rung.sizeUsd)}</span></h3>
        <span className={past ? "text-danger" : ""}>{labelFor(rung, tolerance)}</span>
      </div>
      <p className="num mt-2 text-xs text-muted">Sell proceeds {formatUsd(rung.sell?.proceedsUsd ?? null)} · price {formatUsd(rung.sell?.effectivePriceUsd ?? null)} · slippage {formatPct(rung.sell?.slippageVsReferencePercent ?? null)} · impact {formatPct(rung.sell?.adverseImpactPercent ?? null)} · fee {formatUsd(rung.sell?.estimatedFeeUsd ?? null)}</p>
      <p className="num text-xs text-muted">Buy tokens {rung.buy?.outputAmount == null ? "Unavailable" : rung.buy.outputAmount.toLocaleString("en-GB", { maximumFractionDigits: 4 })} · price {formatUsd(rung.buy?.effectivePriceUsd ?? null)} · slippage {formatPct(rung.buy?.slippageVsReferencePercent ?? null)}</p>
      {rung.sellError ? <p className="text-xs text-danger">{rung.sellError}</p> : null}
      {rung.buyError ? <p className="text-xs text-danger">{rung.buyError}</p> : null}
    </article>
  );
}
