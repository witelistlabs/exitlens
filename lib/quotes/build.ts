import { adverseImpactPercent, estimatedFeeUsd, fromRawAmount, sellSlippagePercent, buySlippagePercent, effectivePriceUsd, signedImpactPercent, USDC_DECIMALS } from "@/lib/calc/slippage";

export type NormalisedQuote = {
  inAmountRaw: string;
  outAmountRaw: string;
  otherAmountThresholdRaw: string | null;
  signedImpactPercent: number | null;
  adverseImpactPercent: number | null;
  feeBps: number | null;
  router: string | null;
};

export type QuoteSideView = {
  dataKind: "live_executable" | "sample";
  fetchedAt: string;
  inputAmount: number | null;
  outputAmount: number | null;
  proceedsUsd: number | null;
  effectivePriceUsd: number | null;
  slippageVsReferencePercent: number | null;
  signedImpactPercent: number | null;
  adverseImpactPercent: number | null;
  feeBps: number | null;
  estimatedFeeUsd: number | null;
  minimumOutput: number | null;
  router: string | null;
};

export function mapJupiterOrder(payload: unknown): NormalisedQuote | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const inAmount = typeof record.inAmount === "string" ? record.inAmount : null;
  const outAmount = typeof record.outAmount === "string" ? record.outAmount : null;
  if (!inAmount || !outAmount) return null;
  const priceImpact = typeof record.priceImpact === "number" ? record.priceImpact : null;
  const priceImpactPct = typeof record.priceImpactPct === "string" ? record.priceImpactPct : null;
  const signed = signedImpactPercent(priceImpact, priceImpactPct);
  const feeBps = typeof record.feeBps === "number" && Number.isFinite(record.feeBps) ? record.feeBps : null;
  const router = typeof record.router === "string" ? record.router : null;
  const threshold = typeof record.otherAmountThreshold === "string" ? record.otherAmountThreshold : null;
  return {
    inAmountRaw: inAmount,
    outAmountRaw: outAmount,
    otherAmountThresholdRaw: threshold,
    signedImpactPercent: signed,
    adverseImpactPercent: adverseImpactPercent(signed),
    feeBps,
    router,
  };
}

export function buildSellSide(
  quote: NormalisedQuote,
  tokenDecimals: number,
  referencePriceUsd: number,
  fetchedAt: string,
  sample: boolean,
): QuoteSideView {
  const tokensIn = fromRawAmount(quote.inAmountRaw, tokenDecimals);
  const usdcOut = fromRawAmount(quote.outAmountRaw, USDC_DECIMALS);
  const effective = tokensIn != null && usdcOut != null ? effectivePriceUsd(usdcOut, tokensIn) : null;
  const slippage = effective == null ? null : sellSlippagePercent(effective, referencePriceUsd);
  const minimum = quote.otherAmountThresholdRaw ? fromRawAmount(quote.otherAmountThresholdRaw, USDC_DECIMALS) : null;
  return {
    dataKind: sample ? "sample" : "live_executable",
    fetchedAt,
    inputAmount: tokensIn,
    outputAmount: usdcOut,
    proceedsUsd: usdcOut,
    effectivePriceUsd: effective,
    slippageVsReferencePercent: slippage,
    signedImpactPercent: quote.signedImpactPercent,
    adverseImpactPercent: quote.adverseImpactPercent,
    feeBps: quote.feeBps,
    estimatedFeeUsd: estimatedFeeUsd(usdcOut, quote.feeBps),
    minimumOutput: minimum,
    router: quote.router,
  };
}

export function buildBuySide(
  quote: NormalisedQuote,
  tokenDecimals: number,
  referencePriceUsd: number,
  fetchedAt: string,
  sample: boolean,
): QuoteSideView {
  const usdcIn = fromRawAmount(quote.inAmountRaw, USDC_DECIMALS);
  const tokensOut = fromRawAmount(quote.outAmountRaw, tokenDecimals);
  const effective = usdcIn != null && tokensOut != null ? effectivePriceUsd(usdcIn, tokensOut) : null;
  const slippage = effective == null ? null : buySlippagePercent(effective, referencePriceUsd);
  const minimum = quote.otherAmountThresholdRaw ? fromRawAmount(quote.otherAmountThresholdRaw, tokenDecimals) : null;
  return {
    dataKind: sample ? "sample" : "live_executable",
    fetchedAt,
    inputAmount: usdcIn,
    outputAmount: tokensOut,
    proceedsUsd: null,
    effectivePriceUsd: effective,
    slippageVsReferencePercent: slippage,
    signedImpactPercent: quote.signedImpactPercent,
    adverseImpactPercent: quote.adverseImpactPercent,
    feeBps: quote.feeBps,
    estimatedFeeUsd: estimatedFeeUsd(usdcIn, quote.feeBps),
    minimumOutput: minimum,
    router: quote.router,
  };
}
