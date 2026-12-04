import { QUOTE_MULTIPLES, USDC_DECIMALS, USDC_MINT, toRawAmount, tokensForUsd } from "@/lib/calc/slippage";
import { SAMPLE_MINT, sampleLadder } from "@/lib/demo/sample";
import { DataError, isDemoMode } from "@/lib/errors";
import { buildBuySide, buildSellSide } from "@/lib/quotes/build";
import { jupiterOrder, jupiterStaggerMs, sleep } from "@/lib/server/jupiter";
import { canonicalMint } from "@/lib/server/solana";
import type { QuoteLadder, QuoteRung } from "@/lib/types";

export type QuoteRequest = {
  mint: string;
  decimals: number;
  sizeUsd: number;
  referencePriceUsd: number;
  slippageBps: number;
  referenceKind: QuoteLadder["referenceKind"];
};

function validate(input: QuoteRequest): QuoteRequest {
  let mint = "";
  try {
    mint = canonicalMint(input.mint);
  } catch {
    throw new DataError("That does not look like a Solana address.", 400, "input");
  }
  if (!Number.isInteger(input.decimals) || input.decimals < 0 || input.decimals > 18) {
    throw new DataError("Token decimals are missing, so a quote amount cannot be built.", 400, "input");
  }
  if (!(input.sizeUsd > 0) || input.sizeUsd > 10_000_000) {
    throw new DataError("Position size has to be above zero and at most 10,000,000 USD.", 400, "input");
  }
  if (!(input.referencePriceUsd > 0)) {
    throw new DataError("A reference price above zero is required before quotes can be sized.", 400, "input");
  }
  if (!Number.isInteger(input.slippageBps) || input.slippageBps < 0 || input.slippageBps > 10_000) {
    throw new DataError("Slippage tolerance has to be from 0 to 10,000 basis points.", 400, "input");
  }
  return { ...input, mint };
}

async function oneSide(run: () => Promise<QuoteRung["sell"]>): Promise<{ value: QuoteRung["sell"]; error: string | null }> {
  try {
    return { value: await run(), error: null };
  } catch (error) {
    return { value: null, error: error instanceof Error ? error.message : "Quote failed." };
  }
}

function pickMultiples(multiples: number[] | undefined): number[] {
  if (!multiples || multiples.length === 0) return [...QUOTE_MULTIPLES];
  const allowed = new Set<number>(QUOTE_MULTIPLES);
  const picked = [...new Set(multiples)].filter((multiple) => allowed.has(multiple)).sort((a, b) => a - b);
  if (picked.length === 0) {
    throw new DataError(`Quote size multiple has to be one of ${QUOTE_MULTIPLES.join(", ")}.`, 400, "input");
  }
  return picked;
}

async function loadRung(request: QuoteRequest, multiple: number, fetchedAt: string, stepMs: number): Promise<QuoteRung> {
  const sizeUsd = request.sizeUsd * multiple;
  const tokens = tokensForUsd(sizeUsd, request.referencePriceUsd);
  if (tokens == null) {
    throw new DataError("The position size could not be turned into a token amount.", 400, "input");
  }
  let sellRaw = "0";
  let buyRaw = "0";
  try {
    sellRaw = toRawAmount(tokens, request.decimals);
    buyRaw = toRawAmount(sizeUsd, USDC_DECIMALS);
  } catch (error) {
    throw new DataError(error instanceof Error ? error.message : "Amount conversion failed.", 400, "input");
  }
  if (sellRaw === "0" || buyRaw === "0") {
    return {
      multiple,
      sizeUsd,
      sell: null,
      buy: null,
      sellError: "Size is too small for the token decimals.",
      buyError: "Size is too small for the token decimals.",
    };
  }
  const step = Math.max(0, (QUOTE_MULTIPLES as readonly number[]).indexOf(multiple));
  const sellDelay = step * stepMs;
  // The sell side drives every exit figure, so it goes first. The buy side follows half a step later.
  const [sell, buy] = await Promise.all([
    oneSide(async () => {
      if (sellDelay > 0) await sleep(sellDelay);
      const quote = await jupiterOrder(request.mint, USDC_MINT, sellRaw, request.slippageBps);
      return buildSellSide(quote, request.decimals, request.referencePriceUsd, fetchedAt, false);
    }),
    oneSide(async () => {
      const buyDelay = sellDelay + stepMs / 2;
      if (buyDelay > 0) await sleep(buyDelay);
      const quote = await jupiterOrder(USDC_MINT, request.mint, buyRaw, request.slippageBps);
      return buildBuySide(quote, request.decimals, request.referencePriceUsd, fetchedAt, false);
    }),
  ]);
  return { multiple, sizeUsd, sell: sell.value, buy: buy.value, sellError: sell.error, buyError: buy.error };
}

export const QUOTE_ASSUMPTION =
  "Buy quotes treat 1 USDC as 1 USD. That is an assumption, not a separate CoinGecko USDC price. Quotes omit the taker, so Jupiter returns no transaction.";

/**
 * Quotes the requested size multiples (all four by default). Rungs run in parallel, each
 * delayed by its ladder position so a burst does not trip the Jupiter rate limit. 429s are
 * retried in jupiterOrder.
 */
export async function loadQuotes(input: QuoteRequest & { multiples?: number[] }): Promise<QuoteLadder> {
  const request = validate(input);
  const multiples = pickMultiples(input.multiples);
  if (isDemoMode()) {
    if (request.mint !== SAMPLE_MINT) {
      throw new DataError("Demo mode only quotes the recorded sample token.", 404, "demo");
    }
    const ladder = sampleLadder(request);
    return { ...ladder, rungs: ladder.rungs.filter((rung) => multiples.includes(rung.multiple)) };
  }
  const fetchedAt = new Date().toISOString();
  const step = jupiterStaggerMs();
  const rungs = await Promise.all(multiples.map((multiple) => loadRung(request, multiple, fetchedAt, step)));
  return {
    demo: false,
    fetchedAt,
    mint: request.mint,
    referencePriceUsd: request.referencePriceUsd,
    referenceKind: request.referenceKind,
    slippageBps: request.slippageBps,
    assumption: QUOTE_ASSUMPTION,
    rungs,
  };
}
