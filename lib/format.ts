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
 * Plain decimal with `significant` significant figures.
 * `toPrecision` is expanded by string, so a price like 0.000001904 cannot collapse to 0.0000019.
 * Trailing zeros after the decimal are removed. Values are not passed back through a float.
 */
export function formatSignificantPlain(value: number, significant = 4): string {
  if (!Number.isFinite(value)) return "Unavailable";
  if (value === 0) return "0";
  const negative = value < 0;
  const precise = Math.abs(value).toPrecision(Math.max(1, significant));
  const plain = /e/i.test(precise) ? expandExponent(precise) : precise;
  const trimmed = plain.includes(".") ? plain.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : plain;
  return `${negative ? "-" : ""}${trimmed}`;
}

/** Expand a toPrecision exponent string such as 1.904e-6 into 0.000001904. */
function expandExponent(text: string): string {
  const match = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);
  if (!match) return text;
  const digits = `${match[1]}${match[2] ?? ""}`;
  const decimalIndex = match[1].length + Number(match[3]);
  if (decimalIndex <= 0) return `0.${"0".repeat(-decimalIndex)}${digits}`;
  if (decimalIndex >= digits.length) return `${digits}${"0".repeat(decimalIndex - digits.length)}`;
  return `${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}`;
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
  return formatSignificantPlain(value, significant);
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
    if (abs < SCIENTIFIC_BELOW) return `${sign}US$${formatScientific(abs, 4)}`;
    return `${sign}US$${formatSignificantPlain(abs, 4)}`;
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

/**
 * The basis point value formatBps prints. One decimal under 10 bps, whole numbers from 10 up.
 * This is the only rounding step for a displayed bps figure.
 */
export function roundBpsForDisplay(value: number): number {
  return Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
}

/** Basis points with tabular-friendly rounding: one decimal under 10 bps, whole numbers above. */
export function formatBps(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const rounded = roundBpsForDisplay(value);
  const text = rounded.toLocaleString("en-GB", { maximumFractionDigits: 1 });
  return `${Object.is(rounded, -0) ? "0" : text} bps`;
}

/** Integer division, half away from zero. */
function divHalfUp(numerator: number, denominator: number): number {
  const negative = numerator < 0;
  const rounded = Math.floor((Math.abs(numerator) + Math.floor(denominator / 2)) / denominator);
  return negative ? -rounded : rounded;
}

/** Format an integer number of 10^-digits percent units, trimming trailing zeros. */
function formatPercentUnits(units: number, digits: number): string {
  if (units === 0) return "0%";
  const negative = units < 0;
  const abs = Math.abs(units);
  const scale = 10 ** digits;
  const whole = Math.floor(abs / scale);
  const fraction = String(abs % scale).padStart(digits, "0").replace(/0+$/, "");
  const wholeText = whole.toLocaleString("en-GB");
  return `${negative ? "-" : ""}${fraction ? `${wholeText}.${fraction}` : wholeText}%`;
}

/**
 * Percent equivalent of the basis point figure formatBps prints. 100 bps is 1%.
 * Taken from roundBpsForDisplay, not the raw input, using integer arithmetic.
 * Two decimal places under 10%, one from 10% up, chosen from that displayed value.
 * Ties round half away from zero. Trailing zeros are removed.
 * Missing or non-finite values match formatBps.
 */
export function formatBpsPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  // Tenths of the displayed bps. Math.round clears the residue of a one-decimal value.
  const tenths = Math.round(roundBpsForDisplay(value) * 10);
  if (tenths === 0) return "0%";
  // 1,000 bps is 10%. 10,000 tenths is that threshold.
  if (Math.abs(tenths) >= 10_000) return formatPercentUnits(divHalfUp(tenths, 100), 1);
  return formatPercentUnits(divHalfUp(tenths, 10), 2);
}
