export const USDC_DECIMALS = 6;
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const QUOTE_MULTIPLES = [1, 2, 5, 10] as const;

export function toRawAmount(amount: number, decimals: number): string {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Amount must be a finite number of zero or more.");
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new Error("Decimals must be an integer from 0 to 18.");
  }
  const fixed = amount.toFixed(decimals);
  const [whole, frac = ""] = fixed.split(".");
  const digits = `${whole}${frac.padEnd(decimals, "0").slice(0, decimals)}`.replace(/^0+(?=\d)/, "");
  return digits === "" ? "0" : digits;
}

export function fromRawAmount(raw: string, decimals: number): number | null {
  if (!/^\d+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  const padded = raw.padStart(decimals + 1, "0");
  const whole = decimals === 0 ? padded : padded.slice(0, padded.length - decimals);
  const fraction = decimals === 0 ? "" : padded.slice(padded.length - decimals);
  const value = Number(decimals === 0 ? whole : `${whole}.${fraction}`);
  return Number.isFinite(value) ? value : null;
}

export function effectivePriceUsd(quoteCurrency: number, tokens: number): number | null {
  if (!(tokens > 0) || !Number.isFinite(quoteCurrency) || quoteCurrency < 0) return null;
  return quoteCurrency / tokens;
}

export function sellSlippagePercent(effectivePrice: number, referencePrice: number): number | null {
  if (!(referencePrice > 0) || !Number.isFinite(effectivePrice)) return null;
  return ((referencePrice - effectivePrice) / referencePrice) * 100;
}

export function buySlippagePercent(effectivePrice: number, referencePrice: number): number | null {
  if (!(referencePrice > 0) || !Number.isFinite(effectivePrice)) return null;
  return ((effectivePrice - referencePrice) / referencePrice) * 100;
}

export function signedImpactPercent(
  priceImpact: number | null | undefined,
  priceImpactPct?: string | null,
): number | null {
  if (priceImpact != null && Number.isFinite(priceImpact)) return priceImpact;
  if (priceImpactPct == null || priceImpactPct.trim() === "") return null;
  const ratio = Number(priceImpactPct);
  if (!Number.isFinite(ratio)) return null;
  return ratio * 100;
}

export function adverseImpactPercent(signedPercentagePoints: number | null): number | null {
  if (signedPercentagePoints == null || !Number.isFinite(signedPercentagePoints)) return null;
  return Math.max(0, -signedPercentagePoints);
}

export function estimatedFeeUsd(baseUsd: number | null, feeBps: number | null): number | null {
  if (baseUsd == null || feeBps == null) return null;
  if (!Number.isFinite(baseUsd) || !Number.isFinite(feeBps) || baseUsd < 0 || feeBps < 0) return null;
  return baseUsd * (feeBps / 10_000);
}

export function tokensForUsd(sizeUsd: number, referencePriceUsd: number): number | null {
  if (!(sizeUsd > 0) || !(referencePriceUsd > 0)) return null;
  return sizeUsd / referencePriceUsd;
}
