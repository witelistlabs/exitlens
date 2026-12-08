import { describe, expect, it } from "vitest";
import { BINDING_LINE, bindingPercent, bindingPhrase, exitVerdict, type QuotedSize, type VerdictRung } from "@/lib/calc/verdict";

function rung(multiple: number, slippage: number | null, impact: number | null, status: VerdictRung["status"] = "done"): VerdictRung {
  return {
    multiple,
    sizeUsd: 1000 * multiple,
    status,
    available: status === "done" && slippage != null,
    slippagePercent: slippage,
    adverseImpactPercent: impact,
    error: status === "error" ? "Jupiter rate limit reached." : null,
  };
}

describe("exit-capacity verdict", () => {
  it("names the largest quoted size when every size is inside tolerance", () => {
    const verdict = exitVerdict([rung(10, 0.63, 0.56), rung(1, 0.68, 0.76), rung(2, 0.68, 0.76), rung(5, 0.64, 0.62)], 1);
    expect(verdict).toEqual({ kind: "all_inside", inside: { sizeUsd: 10_000, slippagePercent: 0.63, adverseImpactPercent: 0.56 } });
  });

  it("gives the largest size inside tolerance and the first size past it", () => {
    const verdict = exitVerdict([rung(1, 0.2, 0.1), rung(2, 0.6, 0.4), rung(5, 1.4, 1.1), rung(10, 3, 2.8)], 1);
    expect(verdict.kind).toBe("limited");
    if (verdict.kind !== "limited") return;
    expect(verdict.inside.sizeUsd).toBe(2000);
    expect(verdict.outside.sizeUsd).toBe(5000);
  });

  it("checks tolerance against price impact as well as slippage", () => {
    const verdict = exitVerdict([rung(1, 0.3, 1.2), rung(2, 0.3, 1.5), rung(5, 0.3, 2), rung(10, 0.3, 3)], 1);
    expect(verdict.kind).toBe("none_inside");
    if (verdict.kind !== "none_inside") return;
    expect(verdict.outside.sizeUsd).toBe(1000);
    expect(bindingPercent(verdict.outside)).toBe(1.2);
  });

  it("stays pending only while the answer still depends on a pending rung", () => {
    expect(exitVerdict([rung(1, 0.2, 0.1), rung(2, null, null, "pending"), rung(5, 2, 2), rung(10, 3, 3)], 1).kind).toBe("pending");
    // 1x is already past tolerance, so the pending larger sizes cannot change the answer.
    expect(exitVerdict([rung(1, 2, 2), rung(2, null, null, "pending"), rung(5, null, null, "pending"), rung(10, null, null, "pending")], 1).kind).toBe("none_inside");
    expect(exitVerdict([], 1).kind).toBe("pending");
  });

  it("marks larger sizes unconfirmed when a quote fails", () => {
    const verdict = exitVerdict([rung(1, 0.2, 0.1), rung(2, null, null, "error"), rung(5, 0.4, 0.3), rung(10, 0.5, 0.4)], 1);
    expect(verdict).toEqual({
      kind: "unconfirmed",
      inside: { sizeUsd: 1000, slippagePercent: 0.2, adverseImpactPercent: 0.1 },
      missingSizeUsd: 2000,
      error: "Jupiter rate limit reached.",
    });
  });

  it("names the worse of slippage and price impact", () => {
    const bonk: QuotedSize = { sizeUsd: 10_000, slippagePercent: 0.07, adverseImpactPercent: 0.19 };
    expect(bindingPercent(bonk)).toBe(0.19);
    expect(bindingPhrase(bonk)).toBe("0.19% price impact");
    expect(bindingPhrase({ sizeUsd: 10_000, slippagePercent: 0.4, adverseImpactPercent: 0.19 })).toBe("0.4% slippage");
    expect(bindingPhrase({ sizeUsd: 10_000, slippagePercent: 0.2, adverseImpactPercent: 0.2 })).toBe("0.2% slippage");
    expect(bindingPhrase({ sizeUsd: 1, slippagePercent: null, adverseImpactPercent: null })).toBe("a reading that is unavailable");
    expect(BINDING_LINE).toBe("ExitLens shows the worse of slippage and price impact, so the cost is never understated.");
  });

  it("uses the quoted values as they are, even when impact is not monotonic", () => {
    const verdict = exitVerdict([rung(1, 0.51, 0.51), rung(2, 0.49, 0.49), rung(5, 0.5, 0.5), rung(10, 0.5, 0.5)], 1);
    expect(verdict).toEqual({ kind: "all_inside", inside: { sizeUsd: 10_000, slippagePercent: 0.5, adverseImpactPercent: 0.5 } });
  });
});
