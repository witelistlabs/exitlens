import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_MINT } from "@/lib/demo/sample";
import { loadQuotes } from "@/lib/server/quotes";

const BASE = { mint: SAMPLE_MINT, decimals: 6, sizeUsd: 1000, referencePriceUsd: 1, slippageBps: 100, referenceKind: "indicative_coingecko" as const };

describe("quote route sizes", () => {
  let previous: string | undefined;
  beforeEach(() => {
    previous = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "1";
  });
  afterEach(() => {
    process.env.DEMO_MODE = previous;
  });

  it("returns all four sizes by default", async () => {
    const ladder = await loadQuotes(BASE);
    expect(ladder.rungs.map((rung) => rung.multiple)).toEqual([1, 2, 5, 10]);
  });

  it("returns one size when asked, so the browser can fill rows in as they arrive", async () => {
    const ladder = await loadQuotes({ ...BASE, multiples: [5] });
    expect(ladder.rungs.map((rung) => rung.multiple)).toEqual([5]);
    expect(ladder.rungs[0]?.sizeUsd).toBe(5000);
  });

  it("rejects a size multiple outside the ladder", async () => {
    await expect(loadQuotes({ ...BASE, multiples: [3] })).rejects.toThrow("Quote size multiple");
  });
});
