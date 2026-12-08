import { describe, expect, it } from "vitest";
import { formatBps, formatBpsPct, formatNumber, formatPct, formatPrecise, formatScientific, formatSignificantPlain, formatUsd, formatUsdCompact, formatUsdShort } from "@/lib/format";

describe("number formatting", () => {
  it("keeps Bonk-scale prices exact instead of rounding them to 0.000002", () => {
    expect(formatPrecise(0.00000192)).toBe("0.00000192");
    expect(formatPrecise(0.0000016)).toBe("0.0000016");
    expect(formatPrecise(0.00000192 - 0.0000016)).toBe("0.00000032");
    expect(formatPrecise(3.44e-7)).toBe("0.000000344");
  });

  it("never prints a non-zero value as 0", () => {
    for (const value of [1e-7, 3.2e-7, 5e-9, 1.234e-12, -4e-10, 0.004, 0.0000049]) {
      const text = formatPrecise(value);
      expect(text).not.toMatch(/^-?0(\.0*)?$/);
      expect(formatNumber(value)).not.toMatch(/^-?0(\.0*)?$/);
      expect(formatUsd(value)).not.toMatch(/\$0(\.0*)?$/);
    }
    expect(formatPct(0.0004)).toBe("0.0004%");
  });

  it("uses scientific notation below 1e-8", () => {
    expect(formatPrecise(3.2e-9)).toBe("3.2 × 10⁻⁹");
    expect(formatPrecise(-1.5e-12)).toBe("-1.5 × 10⁻¹²");
    expect(formatScientific(1.23456789e-10, 4)).toBe("1.235 × 10⁻¹⁰");
  });

  it("keeps ordinary values readable", () => {
    expect(formatPrecise(0)).toBe("0");
    expect(formatPrecise(10_000)).toBe("10,000");
    expect(formatPrecise(558.1395348837209)).toBe("558.14");
    expect(formatPrecise(16.666666666666664)).toBe("16.6667");
    expect(formatPrecise(0.985)).toBe("0.985");
    expect(formatPrecise(290_697_674.4186047)).toBe("290,697,674.42");
    expect(formatPrecise(null)).toBe("Unavailable");
  });

  it("formats dollars for tiny prices and headlines", () => {
    expect(formatUsd(0.00000192)).toBe("US$0.00000192");
    expect(formatSignificantPlain(0.000001904, 4)).toBe("0.000001904");
    expect(formatUsd(0.000001904)).toBe("US$0.000001904");
    expect(formatUsd(0.000001904)).not.toBe("US$0.0000019");
    expect(formatUsd(-0.000001904)).toBe("-US$0.000001904");
    expect(formatUsd(1.904e-7)).toBe("US$0.0000001904");
    expect(formatUsd(1.89e-9)).toBe("US$1.89 × 10⁻⁹");
    expect(formatUsd(558.1395)).toBe("US$558.14");
    expect(formatUsd(0)).toBe("US$0.00");
    expect(formatUsdCompact(10_000)).toBe("US$10,000");
    expect(formatUsdCompact(2_500.5)).toBe("US$2,500.50");
  });
});

describe("formatBps", () => {
  it("rounds to one decimal under 10 bps and whole numbers above", () => {
    expect(formatBps(4.26)).toBe("4.3 bps");
    expect(formatBps(62.4)).toBe("62 bps");
    expect(formatBps(1234.6)).toBe("1,235 bps");
    expect(formatBps(-3.04)).toBe("-3 bps");
    expect(formatBps(-0.01)).toBe("0 bps");
  });
  it("says unavailable for missing values", () => {
    expect(formatBps(null)).toBe("Unavailable");
    expect(formatBps(Number.NaN)).toBe("Unavailable");
  });
});

describe("formatBpsPct", () => {
  it("shows the percent beside a basis point figure, with 100 bps as 1%", () => {
    expect(formatBpsPct(34)).toBe("0.34%");
    expect(formatBpsPct(8.2)).toBe("0.08%");
    expect(formatBpsPct(100)).toBe("1%");
    expect(formatBpsPct(66)).toBe("0.66%");
    expect(formatBpsPct(1250)).toBe("12.5%");
    expect(formatBpsPct(0)).toBe("0%");
    expect(formatBpsPct(50)).toBe("0.5%");
    expect(formatBpsPct(0.4)).toBe("0%");
    expect(formatBpsPct(1000)).toBe("10%");
  });

  it("rounds halfway cases from the bps figure formatBps prints", () => {
    expect(formatBps(0.45)).toBe("0.5 bps");
    expect(formatBpsPct(0.45)).toBe("0.01%");
    expect(formatBps(1.45)).toBe("1.5 bps");
    expect(formatBpsPct(1.45)).toBe("0.02%");
    expect(formatBps(1.5)).toBe("1.5 bps");
    expect(formatBpsPct(1.5)).toBe("0.02%");
    expect(formatBps(15.5)).toBe("16 bps");
    expect(formatBpsPct(15.5)).toBe("0.16%");
    expect(formatBps(999.5)).toBe("1,000 bps");
    expect(formatBpsPct(999.5)).toBe("10%");
    expect(formatBps(1004.5)).toBe("1,005 bps");
    expect(formatBpsPct(1004.5)).toBe("10.1%");
    expect(formatBps(1004.9)).toBe("1,005 bps");
    expect(formatBpsPct(1004.9)).toBe("10.1%");
    expect(formatBps(1044.5)).toBe("1,045 bps");
    expect(formatBpsPct(1044.5)).toBe("10.5%");
    expect(formatBps(1045)).toBe("1,045 bps");
    expect(formatBpsPct(1045)).toBe("10.5%");
    expect(formatBps(1250)).toBe("1,250 bps");
    expect(formatBpsPct(1250)).toBe("12.5%");
  });

  it("keeps the sign on negative values", () => {
    expect(formatBpsPct(-34)).toBe("-0.34%");
    expect(formatBpsPct(-1254)).toBe("-12.5%");
    expect(formatBps(-1.5)).toBe("-1.5 bps");
    expect(formatBpsPct(-1.5)).toBe("-0.02%");
    expect(formatBps(-15.5)).toBe("-15 bps");
    expect(formatBpsPct(-15.5)).toBe("-0.15%");
    expect(formatBps(-999.5)).toBe("-999 bps");
    expect(formatBpsPct(-999.5)).toBe("-9.99%");
    expect(formatBps(-1045)).toBe("-1,045 bps");
    expect(formatBpsPct(-1045)).toBe("-10.5%");
  });

  it("says unavailable for missing or non-finite values", () => {
    expect(formatBpsPct(null)).toBe("Unavailable");
    expect(formatBpsPct(undefined)).toBe("Unavailable");
    expect(formatBpsPct(Number.NaN)).toBe("Unavailable");
    expect(formatBpsPct(Number.POSITIVE_INFINITY)).toBe("Unavailable");
    expect(formatBpsPct(Number.NEGATIVE_INFINITY)).toBe("Unavailable");
  });
});

/** Half away from zero. Independent of formatBpsPct, so the property test can disagree with a bad implementation. */
function divHalfUp(numerator: number, denominator: number): number {
  const negative = numerator < 0;
  const rounded = Math.floor((Math.abs(numerator) + Math.floor(denominator / 2)) / denominator);
  return negative ? -rounded : rounded;
}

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

/** Correctly rounded percent of the number inside a formatBps string, parsed as digits not as a float. */
function percentOfPrintedBps(printed: string): string {
  if (!printed.endsWith(" bps")) throw new Error(`not a bps figure: ${printed}`);
  const body = printed.slice(0, -4).replace(/,/g, "");
  const negative = body.startsWith("-");
  const unsigned = negative ? body.slice(1) : body;
  const [wholeText, fraction = ""] = unsigned.split(".");
  if (fraction.length > 1) throw new Error(`unexpected bps fraction: ${printed}`);
  const tenths = (Number(wholeText) * 10 + (fraction === "" ? 0 : Number(fraction))) * (negative ? -1 : 1);
  if (tenths === 0) return "0%";
  const oneDecimal = Math.abs(tenths) >= 10_000;
  return formatPercentUnits(divHalfUp(tenths, oneDecimal ? 100 : 10), oneDecimal ? 1 : 2);
}

describe("formatBpsPct agrees with formatBps", () => {
  it("equals the rounded percent of the printed bps figure across a sweep", () => {
    const samples = [0.45, 1.45, 1.5, 15.5, 999.5, 1004.5, 1004.9, 1044.5, 1045, 1250];
    for (let step = -1500 * 20; step <= 1500 * 20; step += 1) samples.push(step / 20);
    for (const value of samples) {
      const printed = formatBps(value);
      const expected = percentOfPrintedBps(printed);
      if (formatBpsPct(value) !== expected) {
        expect(formatBpsPct(value), `${value} prints ${printed}`).toBe(expected);
      }
    }
  });
});

describe("formatUsdShort", () => {
  it("abbreviates large values for dense tables", () => {
    expect(formatUsdShort(34_210)).toBe("US$34.2K");
    expect(formatUsdShort(1_208_262.4)).toBe("US$1.21M");
    expect(formatUsdShort(674_000)).toBe("US$674K");
    expect(formatUsdShort(2_400_000_000)).toBe("US$2.4B");
    expect(formatUsdShort(-5_500)).toBe("-US$5.5K");
  });
  it("keeps small values precise and marks missing ones", () => {
    expect(formatUsdShort(558.1395)).toBe("US$558.14");
    expect(formatUsdShort(null)).toBe("n/a");
    expect(formatUsdShort(Number.NaN)).toBe("n/a");
  });
});
