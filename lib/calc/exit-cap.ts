import { pastTolerance } from "@/lib/calc/tolerance";

export type ExitRungInput = {
  multiple: number;
  sizeUsd: number;
  available: boolean;
  slippagePercent: number | null;
  adverseImpactPercent: number | null;
};

export type ExitLimit = {
  limitUsd: number | null;
  firstPastMultiple: number | null;
  stoppedForMissingQuote: boolean;
};

export function exitLiquidityLimit(rungs: ExitRungInput[], tolerancePercent: number): ExitLimit {
  const sorted = [...rungs].sort((a, b) => a.multiple - b.multiple);
  let limitUsd: number | null = null;
  for (const rung of sorted) {
    if (!rung.available) {
      return { limitUsd, firstPastMultiple: null, stoppedForMissingQuote: true };
    }
    if (pastTolerance(rung.slippagePercent, rung.adverseImpactPercent, tolerancePercent)) {
      return {
        limitUsd: limitUsd ?? 0,
        firstPastMultiple: rung.multiple,
        stoppedForMissingQuote: false,
      };
    }
    limitUsd = rung.sizeUsd;
  }
  return { limitUsd, firstPastMultiple: null, stoppedForMissingQuote: false };
}
