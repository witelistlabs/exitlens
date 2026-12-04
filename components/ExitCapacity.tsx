"use client";

import Link from "next/link";
import { exitVerdict, type QuotedSize } from "@/lib/calc/verdict";
import { formatPct, formatQuoteTime, formatUsdCompact } from "@/lib/format";
import { toVerdictRungs, type RungState } from "@/lib/quotes/rungs";
import { Eyebrow, Kind, Panel, Skeleton } from "@/components/ui";

function slippagePhrase(size: QuotedSize): string {
  const value = size.slippagePercent;
  if (value == null || !Number.isFinite(value)) return "a slippage reading that is unavailable";
  if (value <= 0) return "no slippage against the reference price";
  return `${formatPct(value)} slippage`;
}

function readings(size: QuotedSize): string {
  return `${formatPct(size.slippagePercent)} slippage and ${formatPct(size.adverseImpactPercent)} price impact`;
}

/**
 * The exit-capacity verdict: the largest quoted sell size inside tolerance, and the first
 * size past it. Built only from the shared Jupiter sell quotes, as returned.
 */
export function ExitCapacity({
  mint,
  rungs,
  sizeUsd,
  tolerancePercent,
  quotedAt,
  sample,
  error,
}: {
  mint: string;
  rungs: RungState[];
  sizeUsd: number;
  tolerancePercent: number;
  quotedAt: string | null;
  sample: boolean;
  error: string | null;
}) {
  const verdict = exitVerdict(toVerdictRungs(rungs), tolerancePercent);
  const tolerance = formatPct(tolerancePercent);
  const exitHref = `/exit?mint=${encodeURIComponent(mint)}`;

  if (rungs.length === 0 || verdict.kind === "pending") {
    if (error) {
      return (
        <Panel className="border-warn">
          <Eyebrow>Exit capacity</Eyebrow>
          <p className="mt-2 text-lg font-medium">Exit capacity is unavailable.</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
        </Panel>
      );
    }
    return (
      <Panel>
        <Eyebrow>Exit capacity</Eyebrow>
        <div aria-busy="true" aria-label="Loading sell quotes" className="mt-3 space-y-2">
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </Panel>
    );
  }

  let headline = "";
  let tone = "text-ink";
  const details: string[] = [];
  if (verdict.kind === "all_inside") {
    const multiple = Math.round(verdict.inside.sizeUsd / sizeUsd);
    headline = `You can exit ${formatUsdCompact(verdict.inside.sizeUsd)} at ${slippagePhrase(verdict.inside)}.`;
    tone = "text-accent";
    details.push(
      `That is the largest size quoted, ${multiple} times your ${formatUsdCompact(sizeUsd)} position size, and it is inside your ${tolerance} tolerance with ${formatPct(verdict.inside.adverseImpactPercent)} price impact. Larger sizes were not quoted.`,
    );
  } else if (verdict.kind === "limited") {
    headline = `You cannot exit ${formatUsdCompact(verdict.outside.sizeUsd)} inside your ${tolerance} tolerance.`;
    tone = "text-warn";
    details.push(`The largest quoted size inside tolerance is ${formatUsdCompact(verdict.inside.sizeUsd)}, at ${slippagePhrase(verdict.inside)}.`);
    details.push(`At ${formatUsdCompact(verdict.outside.sizeUsd)} the quote shows ${readings(verdict.outside)}.`);
  } else if (verdict.kind === "none_inside") {
    headline = `You cannot exit ${formatUsdCompact(verdict.outside.sizeUsd)} inside your ${tolerance} tolerance.`;
    tone = "text-danger";
    details.push(`No quoted size is inside tolerance. ${formatUsdCompact(verdict.outside.sizeUsd)} is the smallest size quoted, and it shows ${readings(verdict.outside)}.`);
  } else if (verdict.inside) {
    headline = `You can exit ${formatUsdCompact(verdict.inside.sizeUsd)} at ${slippagePhrase(verdict.inside)}.`;
    details.push(`The ${formatUsdCompact(verdict.missingSizeUsd)} sell quote failed, so larger sizes are unconfirmed.${verdict.error ? ` ${verdict.error}` : ""}`);
  } else {
    headline = "Exit capacity is unavailable.";
    tone = "text-warn";
    details.push(`The ${formatUsdCompact(verdict.missingSizeUsd)} sell quote failed, so no size can be confirmed.${verdict.error ? ` ${verdict.error}` : ""}`);
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Eyebrow>Exit capacity at your size and tolerance</Eyebrow>
        <Kind kind={sample ? "sample" : "live_executable"} />
      </div>
      <p className={`num mt-2 text-[22px] font-medium leading-tight ${tone}`}>{headline}</p>
      {details.map((line) => (
        <p key={line} className="num mt-1 text-sm text-muted">{line}</p>
      ))}
      <p className="mt-3 text-xs text-muted">
        Quoted {formatQuoteTime(quotedAt)}. {sample ? "Recorded sample quotes, not live Jupiter output." : "A point-in-time Jupiter estimate, not a guarantee of execution."} Slippage is measured against the reference price. Tolerance is checked against the worse of slippage and price impact. <Link className="text-accent" href={exitHref}>Change size or tolerance on the Exit Simulator</Link>.
      </p>
    </Panel>
  );
}
