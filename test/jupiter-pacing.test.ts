import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USDC_MINT } from "@/lib/calc/slippage";
import { loadQuotes } from "@/lib/server/quotes";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const BASE = { mint: BONK, decimals: 5, sizeUsd: 1000, referencePriceUsd: 0.0000018, slippageBps: 100, referenceKind: "indicative_coingecko" as const };

function order(url: string) {
  const params = new URL(url).searchParams;
  const amount = params.get("amount") ?? "1";
  return { inAmount: amount, outAmount: amount, priceImpact: -0.1, feeBps: 2, router: "test", otherAmountThreshold: amount };
}

describe("Jupiter pacing without a key", () => {
  let previousDemo: string | undefined;
  let previousKey: string | undefined;
  beforeEach(() => {
    previousDemo = process.env.DEMO_MODE;
    previousKey = process.env.JUPITER_API_KEY;
    process.env.DEMO_MODE = "0";
    delete process.env.JUPITER_API_KEY;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    process.env.DEMO_MODE = previousDemo;
    if (previousKey == null) delete process.env.JUPITER_API_KEY;
    else process.env.JUPITER_API_KEY = previousKey;
  });

  it("delays each size by its ladder position even when it is requested on its own", async () => {
    const calls: { at: number; sell: boolean }[] = [];
    const start = Date.now();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push({ at: Date.now() - start, sell: new URL(url).searchParams.get("outputMint") === USDC_MINT });
      return new Response(JSON.stringify(order(url)), { status: 200 });
    }));
    const pending = Promise.all([1, 2, 5, 10].map((multiple) => loadQuotes({ ...BASE, sizeUsd: 1001, multiples: [multiple] })));
    await vi.runAllTimersAsync();
    await pending;
    const sells = calls.filter((call) => call.sell).map((call) => call.at).sort((a, b) => a - b);
    const buys = calls.filter((call) => !call.sell).map((call) => call.at).sort((a, b) => a - b);
    expect(sells).toEqual([0, 250, 500, 750]);
    expect(buys).toEqual([125, 375, 625, 875]);
  });

  it("retries a 429 three times before giving up", async () => {
    let sellCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const sell = new URL(url).searchParams.get("outputMint") === USDC_MINT;
      if (sell) sellCalls += 1;
      if (sell && sellCalls <= 3) return new Response("rate limited", { status: 429 });
      return new Response(JSON.stringify(order(url)), { status: 200 });
    }));
    const pending = loadQuotes({ ...BASE, sizeUsd: 1002, multiples: [1] });
    await vi.runAllTimersAsync();
    const ladder = await pending;
    expect(ladder.rungs[0]?.sell).not.toBeNull();
    expect(sellCalls).toBe(4);
  });

  it("reports the rate limit after the third retry fails", async () => {
    let sellCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const sell = new URL(url).searchParams.get("outputMint") === USDC_MINT;
      if (sell) {
        sellCalls += 1;
        return new Response("rate limited", { status: 429 });
      }
      return new Response(JSON.stringify(order(url)), { status: 200 });
    }));
    const pending = loadQuotes({ ...BASE, sizeUsd: 1003, multiples: [1] });
    await vi.runAllTimersAsync();
    const ladder = await pending;
    expect(ladder.rungs[0]?.sell).toBeNull();
    expect(ladder.rungs[0]?.sellError).toContain("rate limit");
    expect(sellCalls).toBe(4);
  });
});
