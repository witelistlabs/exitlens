import { formatPrecise } from "@/lib/format";

export type SizingInput = {
  equityUsd: number;
  riskPercent: number;
  entryPriceUsd: number;
  stopPriceUsd: number;
  slippageTolerancePercent: number;
  executionCostPercent: number;
  exitLimitUsd: number | null;
  /** True while the quote ladder that sets the exit limit is still loading. */
  exitLimitPending?: boolean;
};

export type SizingSuccess = {
  ok: true;
  riskBudgetUsd: number;
  stopDistanceUsd: number;
  stopDistancePercent: number;
  friction: number;
  lossPerTokenUsd: number;
  priceLossPerTokenUsd: number;
  exitCostPerTokenUsd: number;
  maxTokens: number;
  maxNotionalUsd: number;
  maxLossUsd: number;
  estimatedExitCostUsd: number;
  exitLimitUsd: number | null;
  finalNotionalUsd: number;
  finalTokens: number;
  capped: boolean;
  working: string[];
};

export type SizingResult = SizingSuccess | { ok: false; reason: string };

/** Enough precision that every step can be redone by hand, even at Bonk-scale prices. */
function fmt(value: number): string {
  return formatPrecise(value);
}

export function sizePosition(input: SizingInput): SizingResult {
  const {
    equityUsd,
    riskPercent,
    entryPriceUsd,
    stopPriceUsd,
    slippageTolerancePercent,
    executionCostPercent,
    exitLimitUsd,
    exitLimitPending = false,
  } = input;

  if (!(equityUsd > 0)) return { ok: false, reason: "Account equity has to be above zero." };
  if (!(riskPercent > 0) || riskPercent > 100) {
    return { ok: false, reason: "Risk percent has to be above zero and at most 100." };
  }
  if (!(entryPriceUsd > 0)) return { ok: false, reason: "Entry price has to be above zero." };
  if (!(stopPriceUsd > 0)) return { ok: false, reason: "Stop price has to be above zero." };
  if (stopPriceUsd >= entryPriceUsd) {
    return { ok: false, reason: "Stop has to be below the entry. This planner checks a long spot exit." };
  }
  if (slippageTolerancePercent < 0 || slippageTolerancePercent >= 100) {
    return { ok: false, reason: "Slippage tolerance has to be zero or more, and below 100 percent." };
  }
  if (executionCostPercent < 0 || executionCostPercent >= 100) {
    return { ok: false, reason: "Execution cost assumption has to be zero or more, and below 100 percent." };
  }

  const friction = (slippageTolerancePercent + executionCostPercent) / 100;
  if (friction >= 1) {
    return {
      ok: false,
      reason: "Slippage tolerance and the execution cost assumption together are 100 percent or more, so stop proceeds would be zero.",
    };
  }
  if (exitLimitUsd != null && !(exitLimitUsd >= 0)) {
    return { ok: false, reason: "Exit liquidity limit is not a usable number." };
  }

  const riskBudgetUsd = equityUsd * (riskPercent / 100);
  const stopDistanceUsd = entryPriceUsd - stopPriceUsd;
  const stopDistancePercent = (stopDistanceUsd / entryPriceUsd) * 100;
  const netStop = stopPriceUsd * (1 - friction);
  const lossPerTokenUsd = entryPriceUsd - netStop;
  const priceLossPerTokenUsd = stopDistanceUsd;
  const exitCostPerTokenUsd = stopPriceUsd * friction;
  if (!(lossPerTokenUsd > 0)) {
    return { ok: false, reason: "Loss per token is not above zero, so a size cannot be set from this stop." };
  }

  const maxTokens = riskBudgetUsd / lossPerTokenUsd;
  const maxNotionalUsd = maxTokens * entryPriceUsd;
  const maxLossUsd = maxTokens * lossPerTokenUsd;
  const estimatedExitCostUsd = maxTokens * exitCostPerTokenUsd;
  const capped = exitLimitUsd != null && exitLimitUsd < maxNotionalUsd;
  const finalNotionalUsd = capped ? (exitLimitUsd as number) : maxNotionalUsd;
  const finalTokens = finalNotionalUsd / entryPriceUsd;

  const working = [
    `Risk budget = equity times risk percent = ${fmt(equityUsd)} USD times ${fmt(riskPercent)}% = ${fmt(riskBudgetUsd)} USD.`,
    `Stop distance = entry minus stop = ${fmt(entryPriceUsd)} minus ${fmt(stopPriceUsd)} = ${fmt(stopDistanceUsd)} USD (${fmt(stopDistancePercent)}% of entry).`,
    `Exit cost rate = slippage tolerance plus execution cost assumption = ${fmt(slippageTolerancePercent)}% plus ${fmt(executionCostPercent)}% = ${fmt(friction * 100)}% of the stop price.`,
    `Loss per token = entry minus stop times (1 minus the exit cost rate) = ${fmt(entryPriceUsd)} minus ${fmt(stopPriceUsd)} times ${fmt(1 - friction)} = ${fmt(entryPriceUsd)} minus ${fmt(netStop)} = ${fmt(lossPerTokenUsd)} USD.`,
    `That loss splits into a price gap of ${fmt(priceLossPerTokenUsd)} USD and an exit cost of ${fmt(exitCostPerTokenUsd)} USD per token.`,
    `Size from the risk budget = risk budget divided by loss per token = ${fmt(riskBudgetUsd)} divided by ${fmt(lossPerTokenUsd)} = ${fmt(maxTokens)} tokens, ${fmt(maxNotionalUsd)} USD at the entry.`,
    `Max loss at that size, including the exit cost, = ${fmt(maxLossUsd)} USD. Estimated exit cost for that size = ${fmt(estimatedExitCostUsd)} USD.`,
  ];

  if (exitLimitUsd == null) {
    working.push(
      exitLimitPending
        ? "Exit liquidity limit is still loading from the quote ladder, so this size is provisional until the quotes arrive."
        : "Exit liquidity limit is unavailable, so the maximum defensible size stays at the risk-budget size.",
    );
    working.push(`Maximum defensible position size = ${fmt(finalNotionalUsd)} USD (${fmt(finalTokens)} tokens).`);
  } else if (capped) {
    working.push(`Exit liquidity limit from the quote ladder = ${fmt(exitLimitUsd)} USD.`);
    working.push(
      `Maximum defensible position size = the smaller of ${fmt(maxNotionalUsd)} USD and ${fmt(exitLimitUsd)} USD = ${fmt(finalNotionalUsd)} USD (${fmt(finalTokens)} tokens).`,
    );
  } else {
    working.push(`Exit liquidity limit from the quote ladder = ${fmt(exitLimitUsd)} USD.`);
    working.push(
      `Maximum defensible position size = ${fmt(finalNotionalUsd)} USD (${fmt(finalTokens)} tokens). The exit liquidity limit is wider than the risk budget.`,
    );
  }

  return {
    ok: true,
    riskBudgetUsd,
    stopDistanceUsd,
    stopDistancePercent,
    friction,
    lossPerTokenUsd,
    priceLossPerTokenUsd,
    exitCostPerTokenUsd,
    maxTokens,
    maxNotionalUsd,
    maxLossUsd,
    estimatedExitCostUsd,
    exitLimitUsd,
    finalNotionalUsd,
    finalTokens,
    capped,
    working,
  };
}
