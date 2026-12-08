const SUPERSCRIPT: Record<string, string> = {
  "-": "\u207B",
  "0": "\u2070",
  "1": "\u00B9",
  "2": "\u00B2",
  "3": "\u00B3",
  "4": "\u2074",
  "5": "\u2075",
  "6": "\u2076",
  "7": "\u2077",
  "8": "\u2078",
  "9": "\u2079",
};

/** Below this size, plain decimals get hard to read, so numbers switch to scientific notation. */
export const SCIENTIFIC_BELOW = 1e-8;

function superscript(exponent: number): string {
  return String(exponent)
    .split("")
    .map((char) => SUPERSCRIPT[char] ?? char)
    .join("");
}

/** Scientific notation such as 3.2 × 10⁻⁹, trimmed to the given significant figures. */
export function formatScientific(value: number, significant = 4): string {
  if (!Number.isFinite(value)) return "Unavailable";
  if (value === 0) return "0";
  const [mantissa, exponent] = value.toExponential(Math.max(0, significant - 1)).split("e");
  const trimmed = mantissa.includes(".") ? mantissa.replace(/0+$/, "").replace(/\.$/, "") : mantissa;
  return `${trimmed} \u00D7 10${superscript(Number(exponent))}`;
}

function grouped(value: number, options: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat("en-GB", options).format(value);
}

/**
 * A number with enough precision to redo the arithmetic by hand.
 * Values of 1 or more keep up to `digits` decimals (2 from 100 up, otherwise 4).
 * Values below 1 keep `significant` significant figures, so 0.00000192 stays 0.00000192.
 * Values below 1e-8 use scientific notation. A non-zero value never prints as 0.
 */
export function formatPrecise(value: number | null | undefined, significant = 6): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 100) return grouped(value, { maximumFractionDigits: 2 });
  if (abs >= 1) return grouped(value, { maximumFractionDigits: 4 });
  if (abs < SCIENTIFIC_BELOW) return formatScientific(value, significant);
  return grouped(value, { maximumSignificantDigits: significant, maximumFractionDigits: 20 });
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const text = grouped(value, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  // A non-zero value that rounds to zero at this precision falls back to significant figures.
  if (value !== 0 && /^-?0$/.test(text)) return formatPrecise(value, Math.max(2, digits));
  return text;
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const abs = Math.abs(value);
  if (value !== 0 && abs < 0.01) {
    const sign = value < 0 ? "-" : "";
    return `${sign}US$${formatPrecise(abs, 4)}`;
  }
  return grouped(value, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: abs >= 1 ? 2 : 4 });
}

/** Whole-dollar amounts for headlines: US$10,000 rather than US$10,000.00. */
export function formatUsdCompact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  if (Math.abs(value) >= 1 && Number.isInteger(value)) {
    return grouped(value, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  }
  return formatUsd(value);
}

/** Short money for dense tables: US$34.2K, US$1.21M, US$2.4B. Under US$1,000 it falls back to formatUsd. */
export function formatUsdShort(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const abs = Math.abs(value);
  if (abs < 1000) return formatUsd(value);
  const sign = value < 0 ? "-" : "";
  const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [size, suffix] of units) {
    if (abs >= size) {
      const scaled = abs / size;
      const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
      const text = Number(scaled.toFixed(digits)).toString();
      return `${sign}US$${text}${suffix}`;
    }
  }
  return formatUsd(value);
}

export function formatPct(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  return `${formatNumber(value, digits)}%`;
}

export function formatDays(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  return `${formatNumber(value, 1)} days`;
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "Time unavailable";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

/** Time of day with seconds, for quotes that go stale quickly. */
export function formatQuoteTime(iso: string | null | undefined): string {
  if (!iso) return "Time unavailable";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

export function shortMint(mint: string): string {
  if (mint.length <= 10) return mint;
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

/** Basis points with tabular-friendly rounding: one decimal under 10 bps, whole numbers above. */
export function formatBps(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const rounded = Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  const text = rounded.toLocaleString("en-GB", { maximumFractionDigits: 1 });
  return `${Object.is(rounded, -0) ? "0" : text} bps`;
}

/**
 * Percent equivalent of a basis point figure. 100 bps is 1%.
 * Rounded in basis point space with Math.round, the same half-up rule as formatBps,
 * so the percent agrees with the bps figure shown beside it.
 * Two decimal places under 10% (nearest bps), one decimal place from 10% up (nearest 10 bps).
 * The precision is chosen from the rounded value, so 999.5 bps is 10%. Trailing zeros are removed.
 * Missing or non-finite values match formatBps.
 */
export function formatBpsPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const nearestBps = Math.round(value);
  let percent = nearestBps / 100;
  let digits = 2;
  if (Math.abs(percent) >= 10) {
    percent = Math.round(value / 10) / 10;
    digits = 1;
  }
  if (percent === 0) return "0%";
  return formatPct(percent, digits);
}
