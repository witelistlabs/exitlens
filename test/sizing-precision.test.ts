import { describe, expect, it } from "vitest";
import { sizePosition } from "@/lib/calc/sizing";

/** Reads every number from a working line, so the test can redo the arithmetic it shows. */
function numbers(line: string): number[] {
  const matches = line.match(/-?\d[\d,]*(?:\.\d+)?(?: × 10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)?/g) ?? [];
  const sup: Record<string, string> = { "⁻": "-", "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };
  return matches.map((match) => {
    const [mantissa, power] = match.split(" × 10");
    const base = Number(mantissa.replace(/,/g, ""));
    if (!power) return base;
    return base * 10 ** Number(power.split("").map((char) => sup[char]).join(""));
  });
}

const BONK = {
  equityUsd: 10_000,
  riskPercent: 1,
  entryPriceUsd: 0.00000192,
  stopPriceUsd: 0.0000016,
  slippageTolerancePercent: 1,
  executionCostPercent: 0.5,
  exitLimitUsd: null,
};

describe("position planner working at Bonk-scale prices", () => {
  const result = sizePosition(BONK);
  if (!result.ok) throw new Error("expected a result");
  const working = result.working;

  it("still gives the same result", () => {
    expect(result.maxNotionalUsd).toBeCloseTo(558.1395, 3);
    expect(result.maxTokens).toBeCloseTo(290_697_674.42, 1);
  });

  it("shows the stop distance and loss per token without rounding to zero", () => {
    expect(working[1]).toContain("0.00000192 minus 0.0000016 = 0.00000032 USD");
    expect(working[3]).toContain("0.00000192 minus 0.0000016 times 0.985 = 0.00000192 minus 0.000001576 = 0.000000344 USD");
    expect(working[4]).toContain("price gap of 0.00000032 USD and an exit cost of 0.000000024 USD");
    expect(working[5]).toContain("100 divided by 0.000000344 = 290,697,674.42 tokens, 558.14 USD");
    for (const line of working) {
      expect(line).not.toMatch(/(?:^|\s)0(?: USD|\.)?(?:\s|$)/);
      expect(line).not.toContain("divided by 0 ");
      expect(line).not.toContain("0.000002 ");
    }
  });

  it("lets every displayed step be redone from the displayed numbers", () => {
    const close = (a: number, b: number) => expect(Math.abs(a - b) / Math.abs(b)).toBeLessThan(1e-4);
    const [entry, stop, distance] = numbers(working[1]);
    close(entry - stop, distance);
    const loss = numbers(working[3]);
    // entry, stop, (1 minus rate), entry, net stop, loss per token
    close(loss[2] * loss[3], loss[5]);
    close(loss[4] - loss[5], loss[6]);
    const size = numbers(working[5]);
    const [budget, perToken, tokens, notional] = size.slice(-4);
    close(budget / perToken, tokens);
    close(tokens * entry, notional);
  });

  it("keeps scientific notation reproducible for far smaller prices", () => {
    const tiny = sizePosition({ ...BONK, entryPriceUsd: 4.2e-10, stopPriceUsd: 3.5e-10 });
    if (!tiny.ok) throw new Error("expected a result");
    expect(tiny.working[1]).toContain("4.2 × 10⁻¹⁰ minus 3.5 × 10⁻¹⁰ = 7 × 10⁻¹¹ USD");
    const [entry, stop, distance] = numbers(tiny.working[1]);
    expect(Math.abs(entry - stop - distance) / distance).toBeLessThan(1e-4);
  });

  it("marks the size provisional while the exit quotes are loading", () => {
    const pending = sizePosition({ ...BONK, exitLimitPending: true });
    if (!pending.ok) throw new Error("expected a result");
    expect(pending.working.join(" ")).toContain("still loading");
  });
});
