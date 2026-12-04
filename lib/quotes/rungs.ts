import { QUOTE_MULTIPLES } from "@/lib/calc/slippage";
import type { ExitRungInput } from "@/lib/calc/exit-cap";
import type { VerdictRung } from "@/lib/calc/verdict";
import type { QuoteLadder, QuoteRung } from "@/lib/types";

/** One sell and buy quote at one size multiple, as it moves from pending to settled. */
export type RungState =
  | { status: "pending"; multiple: number; sizeUsd: number }
  | { status: "done"; multiple: number; sizeUsd: number; rung: QuoteRung; fetchedAt: string; demo: boolean; assumption: string }
  | { status: "error"; multiple: number; sizeUsd: number; error: string };

export type QuoteParams = {
  mint: string;
  decimals: number;
  sizeUsd: number;
  referencePriceUsd: number;
  slippageBps: number;
  referenceKind: QuoteLadder["referenceKind"];
};

/** One cache key per mint and size, plus the inputs that change the quote amounts. */
export function quoteKey(params: QuoteParams): string {
  return [params.mint, params.decimals, params.sizeUsd, params.referencePriceUsd, params.slippageBps, params.referenceKind].join("|");
}

export function pendingRungs(sizeUsd: number): RungState[] {
  return QUOTE_MULTIPLES.map((multiple) => ({ status: "pending", multiple, sizeUsd: sizeUsd * multiple }));
}

export function settleRung(rungs: RungState[], next: RungState): RungState[] {
  return rungs.map((rung) => (rung.multiple === next.multiple ? next : rung));
}

/** The settled rungs as a ladder, so existing views keep one shape. Pending rungs are left out. */
export function ladderFromRungs(params: QuoteParams, rungs: RungState[]): QuoteLadder | null {
  const settled = rungs.filter((rung) => rung.status !== "pending");
  if (settled.length === 0) return null;
  const done = settled.filter((rung): rung is Extract<RungState, { status: "done" }> => rung.status === "done");
  const times = done.map((rung) => rung.fetchedAt).sort();
  return {
    demo: done.some((rung) => rung.demo),
    fetchedAt: times[0] ?? new Date().toISOString(),
    mint: params.mint,
    referencePriceUsd: params.referencePriceUsd,
    referenceKind: params.referenceKind,
    slippageBps: params.slippageBps,
    assumption: done[0]?.assumption ?? "",
    rungs: settled
      .map((rung): QuoteRung =>
        rung.status === "done"
          ? rung.rung
          : { multiple: rung.multiple, sizeUsd: rung.sizeUsd, sell: null, buy: null, sellError: rung.error, buyError: rung.error },
      )
      .sort((a, b) => a.multiple - b.multiple),
  };
}

export function toVerdictRungs(rungs: RungState[]): VerdictRung[] {
  return rungs.map((rung) => {
    if (rung.status === "pending") {
      return { multiple: rung.multiple, sizeUsd: rung.sizeUsd, status: "pending", available: false, slippagePercent: null, adverseImpactPercent: null };
    }
    if (rung.status === "error") {
      return { multiple: rung.multiple, sizeUsd: rung.sizeUsd, status: "error", available: false, slippagePercent: null, adverseImpactPercent: null, error: rung.error };
    }
    const sell = rung.rung.sell;
    return {
      multiple: rung.multiple,
      sizeUsd: rung.sizeUsd,
      status: "done",
      available: Boolean(sell),
      slippagePercent: sell?.slippageVsReferencePercent ?? null,
      adverseImpactPercent: sell?.adverseImpactPercent ?? null,
      error: rung.rung.sellError,
    };
  });
}

/**
 * Rungs for exitLiquidityLimit, or null while the limit still depends on a pending rung.
 * The limit is decided once a settled prefix hits a missing quote or a size past tolerance.
 */
export function settledExitRungs(rungs: RungState[], isPast: (rung: ExitRungInput) => boolean): ExitRungInput[] | null {
  const sorted = [...rungs].sort((a, b) => a.multiple - b.multiple);
  const out: ExitRungInput[] = [];
  for (const rung of sorted) {
    if (rung.status === "pending") return null;
    const sell = rung.status === "done" ? rung.rung.sell : null;
    const input: ExitRungInput = {
      multiple: rung.multiple,
      sizeUsd: rung.sizeUsd,
      available: Boolean(sell),
      slippagePercent: sell?.slippageVsReferencePercent ?? null,
      adverseImpactPercent: sell?.adverseImpactPercent ?? null,
    };
    out.push(input);
    if (!input.available || isPast(input)) return out;
  }
  return out;
}
