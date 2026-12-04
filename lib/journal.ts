import type { Category } from "@/lib/calc/categories";
import type { SizingResult } from "@/lib/calc/sizing";
import type { QuoteLadder } from "@/lib/types";

export type JournalInputs = {
  sizeUsd: number;
  equityUsd: number;
  riskPercent: number;
  entryPriceUsd: number;
  stopPriceUsd: number;
  slippageTolerancePercent: number;
  executionCostPercent: number;
};

export type JournalEntry = {
  id: string;
  savedAt: string;
  demo: boolean;
  token: { mint: string; symbol: string | null; name: string | null; decimals: number | null };
  inputs: JournalInputs;
  referencePriceUsd: number | null;
  referenceSource: string | null;
  liquidityUsd: number | null;
  topShare: number | null;
  ladder: QuoteLadder | null;
  dimensions: { id: string; title: string; category: Category | null; supporting: string }[];
  overall: Category | null;
  sizing: SizingResult;
  signature?: { publicKey: string; signature: string; signedAt: string; message: string };
  memo?: { signature: string; cluster: "devnet"; savedAt: string };
  recheck?: {
    fetchedAt: string;
    demo: boolean;
    priceUsd: number | null;
    liquidityUsd: number | null;
    sellProceedsUsd: number | null;
  };
};

export function journalHashPayload(entry: JournalEntry) {
  return {
    version: 1,
    savedAt: entry.savedAt,
    demo: entry.demo,
    mint: entry.token.mint,
    symbol: entry.token.symbol,
    inputs: entry.inputs,
    referencePriceUsd: entry.referencePriceUsd,
    liquidityUsd: entry.liquidityUsd,
    overall: entry.overall,
    dimensions: entry.dimensions.map((dimension) => ({
      id: dimension.id,
      category: dimension.category,
      supporting: dimension.supporting,
    })),
    rungs:
      entry.ladder?.rungs.map((rung) => ({
        multiple: rung.multiple,
        sizeUsd: rung.sizeUsd,
        sellProceedsUsd: rung.sell?.proceedsUsd ?? null,
        sellSlippage: rung.sell?.slippageVsReferencePercent ?? null,
        sellImpact: rung.sell?.adverseImpactPercent ?? null,
        buyOutput: rung.buy?.outputAmount ?? null,
        buySlippage: rung.buy?.slippageVsReferencePercent ?? null,
        buyImpact: rung.buy?.adverseImpactPercent ?? null,
      })) ?? [],
    finalNotionalUsd: entry.sizing.ok ? entry.sizing.finalNotionalUsd : null,
    working: entry.sizing.ok ? entry.sizing.working : [entry.sizing.reason],
  };
}
