"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { COMPARE_DEEP, COMPARE_DEFAULT_USD, COMPARE_THIN, compareHeadline } from "@/lib/compare";
import { formatBps, formatPct, formatUsd, formatUsdCompact, formatUsdShort, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { bagCost } from "@/lib/wallet/holdings";
import type { QuoteParams } from "@/lib/quotes/rungs";
import type { TokenDetail } from "@/lib/types";
import { useQuotes, useSellQuote } from "@/components/state";
import { Eyebrow, Kind, PageHeader, Panel, Skeleton, Timestamp, TokenAvatar, ToleranceTag, ghostButtonClass } from "@/components/ui";

const SIZES = [500, 1_000, 5_000];

type Side = { mint: string; label: string };

function useDetail(mint: string) {
  const [state, setState] = useState<{ mint: string; detail: TokenDetail | null; error: string | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/tokens/${encodeURIComponent(mint)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as TokenDetail & { error?: string };
        if (!response.ok) throw new Error(body.error || "Token request failed.");
        setState({ mint, detail: body, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ mint, detail: null, error: error instanceof Error ? error.message : "Token request failed." });
      });
    return () => controller.abort();
  }, [mint]);
  return state?.mint === mint ? state : null;
}

function paramsFor(detail: TokenDetail | null, sizeUsd: number, tolerancePercent: number): QuoteParams | null {
  if (!detail || detail.decimals == null || detail.referencePriceUsd == null || !(detail.referencePriceUsd > 0)) return null;
  return {
    mint: detail.mint,
    decimals: detail.decimals,
    sizeUsd,
    referencePriceUsd: detail.referencePriceUsd,
    slippageBps: Math.max(0, Math.min(10_000, Math.round(tolerancePercent * 100))),
    referenceKind: "indicative_coingecko",
  };
}

/** Bonk against a genuinely thin token, sold at the same size, with live quotes. */
export function CompareView() {
  const { tolerancePercent } = useQuotes();
  const [sizeUsd, setSizeUsd] = useState(COMPARE_DEFAULT_USD);
  const deep = useDetail(COMPARE_DEEP.mint);
  const thin = useDetail(COMPARE_THIN.mint);
  const deepParams = useMemo(() => paramsFor(deep?.detail ?? null, sizeUsd, tolerancePercent), [deep, sizeUsd, tolerancePercent]);
  const thinParams = useMemo(() => paramsFor(thin?.detail ?? null, sizeUsd, tolerancePercent), [thin, sizeUsd, tolerancePercent]);
  const deepQuote = useSellQuote(deepParams);
  const thinQuote = useSellQuote(thinParams);
  const deepCost = deepParams && deepQuote.state?.status === "done" ? bagCost(sizeUsd, deepQuote.state.rung, tolerancePercent) : null;
  const thinCost = thinParams && thinQuote.state?.status === "done" ? bagCost(sizeUsd, thinQuote.state.rung, tolerancePercent) : null;
  const scale = Math.max(deepCost?.reading.bindingBps ?? 0, thinCost?.reading.bindingBps ?? 0, tolerancePercent * 100, 1);
  const demoBlocked = [deep?.error, thin?.error].some((error) => error && /demo mode/i.test(error));
  const thinSymbol = maskOffensive(thin?.detail?.symbol) || "the thin token";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Liquidity contrast"
        title="Same size, very different exit"
        description={<p className="max-w-xl">Bonk against a real token with thin liquidity, each sold for {formatUsdCompact(sizeUsd)} through the same live Jupiter quote. Information only, not advice to trade.</p>}
        right={
          demoBlocked ? null : <div className="flex gap-1.5" role="group" aria-label="Sell size">
            {SIZES.map((size) => (
              <button key={size} type="button" onClick={() => setSizeUsd(size)} className={`num rounded border px-2 py-1.5 text-xs ${size === sizeUsd ? "border-accent/60 text-accent" : "border-line text-muted hover:text-ink"}`}>
                {formatUsdCompact(size)}
              </button>
            ))}
          </div>
        }
      />
      {demoBlocked ? (
        <Panel>
          <p className="text-sm text-muted">This comparison runs on live CoinGecko and Jupiter data. Demo mode serves one recorded sample token only, so the two live tokens cannot be loaded here. The sample&apos;s ladder is on the <Link className="text-ink underline" href="/exit">Exit Simulator</Link>.</p>
        </Panel>
      ) : (
        <>
          <Panel>
            <Eyebrow>Result</Eyebrow>
            <p className="num mt-2 text-[20px] font-semibold leading-snug sm:text-[24px]">
              {deepCost?.reading.bindingBps != null && thinCost?.reading.bindingBps != null
                ? compareHeadline(
                    { symbol: maskOffensive(deep?.detail?.symbol) || "Bonk", bps: Math.max(deepCost.reading.bindingBps, 0), past: deepCost.past },
                    { symbol: thinSymbol, bps: Math.max(thinCost.reading.bindingBps, 0), past: thinCost.past },
                    formatUsdCompact(sizeUsd),
                    formatPct(tolerancePercent),
                  )
                : deepCost && thinCost
                  ? "Both quotes are in, but one has no slippage or impact reading, so the costs cannot be compared."
                  : "Quoting both tokens…"}
            </p>
            <div className="mt-4 space-y-3">
              <CostBar label={maskOffensive(deep?.detail?.symbol) || "Bonk"} bps={deepCost?.reading.bindingBps ?? null} scale={scale} past={deepCost?.past ?? false} toleranceBps={tolerancePercent * 100} />
              <CostBar label={maskOffensive(thin?.detail?.symbol) || "Thin token"} bps={thinCost?.reading.bindingBps ?? null} scale={scale} past={thinCost?.past ?? false} toleranceBps={tolerancePercent * 100} />
            </div>
            <p className="mt-3 text-xs text-muted">Bars show the binding reading, the worse of slippage and price impact. The tick is your {formatPct(tolerancePercent)} tolerance.</p>
          </Panel>
          <div className="grid gap-4 md:grid-cols-2">
            <SideCard side={COMPARE_DEEP} state={deep} quote={deepQuote} cost={deepCost} />
            <SideCard side={COMPARE_THIN} state={thin} quote={thinQuote} cost={thinCost} />
          </div>
          <p className="text-xs leading-5 text-muted">
            The thin side is Star Atlas (ATLAS), a long-running Solana game token whose DEX liquidity has thinned. It was picked for that contrast, not as a view on the project. Quotes are point-in-time Jupiter estimates, not a guarantee of execution.
          </p>
        </>
      )}
    </div>
  );
}

function CostBar({ label, bps, scale, past, toleranceBps }: { label: string; bps: number | null; scale: number; past: boolean; toleranceBps: number }) {
  const width = bps == null ? 0 : Math.min(Math.max(bps, 0) / scale, 1) * 100;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className={`num ${past ? "text-warn" : "text-ink"}`}>{bps == null ? "…" : formatBps(bps)}{past ? " ▲" : ""}</span>
      </div>
      <div className="relative mt-1.5 h-2.5 rounded-sm bg-elevated">
        <div className={`h-full rounded-sm ${past ? "bg-warn" : "bg-ink"}`} style={{ width: `${width}%` }} />
        <span className="absolute -top-0.5 h-3.5 w-0.5 bg-muted" style={{ left: `${Math.min(toleranceBps / scale, 1) * 100}%` }} aria-hidden="true" />
      </div>
    </div>
  );
}

function SideCard({
  side,
  state,
  quote,
  cost,
}: {
  side: Side;
  state: { detail: TokenDetail | null; error: string | null } | null;
  quote: ReturnType<typeof useSellQuote>;
  cost: ReturnType<typeof bagCost>;
}) {
  const detail = state?.detail ?? null;
  const symbol = maskOffensive(detail?.symbol) || shortMint(side.mint);
  const name = maskOffensive(detail?.name);
  const status = !detail ? null : !quote.state || quote.state.status === "pending" ? "pending" : cost ? (cost.past ? "past" : "inside") : "unavailable";
  const error = state?.error ?? (quote.state?.status === "error" ? quote.state.error : quote.state?.status === "done" && !quote.state.rung.sell ? quote.state.rung.sellError : null);
  return (
    <Panel>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar symbol={symbol} imageUrl={detail?.imageUrl} size={34} />
          <div className="min-w-0">
            <Eyebrow>{side.label}</Eyebrow>
            <p className="truncate text-[15px] font-medium">{symbol} {name && name.toLowerCase() !== symbol.toLowerCase() ? <span className="font-normal text-muted">{name}</span> : null}</p>
          </div>
        </div>
        {status ? <ToleranceTag status={status} short /> : null}
      </div>
      {!detail && !error ? <Skeleton className="mt-4 h-24" /> : null}
      {error ? <p className="mt-3 text-sm text-warn">{error}</p> : null}
      {detail ? (
        <dl className="mt-4 grid grid-cols-2 gap-3">
          <div><dt className="text-xs text-muted">Exit cost</dt><dd className={`num mt-0.5 text-[22px] font-semibold ${cost?.past ? "text-warn" : "text-ink"}`}>{cost ? formatBps(cost.reading.bindingBps) : "…"}</dd></div>
          <div><dt className="text-xs text-muted">Shortfall vs reference</dt><dd className="num mt-0.5 text-[22px] font-semibold">{cost ? formatUsd(cost.reading.shortfallUsd) : "…"}</dd></div>
          <div><dt className="text-xs text-muted">Quoted proceeds</dt><dd className="num mt-0.5 text-sm">{cost ? formatUsd(cost.proceedsUsd) : "…"}</dd></div>
          <div><dt className="text-xs text-muted">Listed liquidity</dt><dd className="num mt-0.5 text-sm">{formatUsdShort(detail.concentration.totalUsd)}</dd></div>
        </dl>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {quote.state?.status === "done" ? <Timestamp at={quote.state.fetchedAt} prefix="Quoted" /> : <span />}
        <div className="flex items-center gap-2">
          <Kind kind="live_executable" />
          {detail ? <button type="button" className={`${ghostButtonClass} px-2 py-1 text-xs`} onClick={quote.refresh}>Requote</button> : null}
          <Link className={`${ghostButtonClass} px-2 py-1 text-xs`} href={`/exit?mint=${side.mint}`}>Check exit</Link>
        </div>
      </div>
    </Panel>
  );
}
