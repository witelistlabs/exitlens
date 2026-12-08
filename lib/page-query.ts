import { MAX_QUOTE_USD } from "@/lib/wallet/holdings";

/** Digits with an optional fraction. No sign, hex prefix, or exponent. */
const PLAIN_POSITIVE_DECIMAL = /^\d+(\.\d+)?$/;

/**
 * Cents from a plain positive decimal. Missing, hex, exponent, zero, and sizes above the quote cap are unusable.
 */
function centsFromPlainDecimal(raw: string): number | null {
  const text = raw.trim();
  if (!PLAIN_POSITIVE_DECIMAL.test(text)) return null;
  const size = Number(text);
  if (!Number.isFinite(size) || !(size > 0)) return null;
  const cents = Math.round(size * 100) / 100;
  if (!(cents > 0) || cents > MAX_QUOTE_USD) return null;
  return cents;
}

/** The number as a plain decimal, or null when it only prints with an exponent. */
function plainDecimalFromNumber(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  const text = value.toString();
  return PLAIN_POSITIVE_DECIMAL.test(text) ? text : null;
}

/** Position size carried into the Exit Simulator. The bag value is rounded to cents, which is how the bag itself is quoted. */
export function exitHref(mint: string, sizeUsd?: number | null): string {
  const params = new URLSearchParams({ mint });
  const size = sizeUsd == null ? null : centsFromPlainDecimal(plainDecimalFromNumber(sizeUsd) ?? "");
  if (size != null) params.set("size", String(size));
  return `/exit?${params.toString()}`;
}

/** Position size from the exit page query. Missing or unusable values leave the current size alone. */
export function positionSizeFromQuery(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  return centsFromPlainDecimal(raw);
}
