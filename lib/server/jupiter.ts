import { cached } from "@/lib/cache";
import { DataError } from "@/lib/errors";
import { mapJupiterOrder, type NormalisedQuote } from "@/lib/quotes/build";

const TTL_MS = 15_000;

/** Three retries on a 429, so four tries in all, with growing waits plus jitter. */
const RETRY_DELAYS_MS = [800, 1_800, 3_500];

/**
 * Delay per ladder step without a key. Each size is its own browser request, so the delay is
 * set by the size's position in the ladder (1x waits 0, 2x one step, 5x two, 10x three) and
 * holds whether the sizes arrive as one request or four. The buy side waits half a step more.
 */
export function jupiterStaggerMs(): number {
  return process.env.JUPITER_API_KEY?.trim() ? 0 : 250;
}

export async function jupiterOrder(
  inputMint: string,
  outputMint: string,
  amount: string,
  slippageBps: number,
): Promise<NormalisedQuote> {
  const key = process.env.JUPITER_API_KEY?.trim();
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount,
    slippageBps: String(slippageBps),
  });
  const url = `https://api.jup.ag/swap/v2/order?${params.toString()}`;
  return cached(`jupiter:${url}`, TTL_MS, () => withRetry(async () => {
    const headers: Record<string, string> = { accept: "application/json" };
    if (key) headers["x-api-key"] = key;
    const response = await fetch(url, { headers, cache: "no-store" });
    const text = await response.text();
    if (response.status === 429) {
      throw new DataError("Jupiter rate limit reached. Wait a moment and try again.", 429, "jupiter");
    }
    if (!response.ok) {
      throw new DataError(text.slice(0, 200) || `Jupiter returned ${response.status}.`, response.status, "jupiter");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new DataError("Jupiter returned a response that was not JSON.", 502, "jupiter");
    }
    const mapped = mapJupiterOrder(payload);
    if (!mapped) throw new DataError("Jupiter returned a quote without amounts.", 502, "jupiter");
    return mapped;
  }));
}

async function withRetry<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const limited = error instanceof DataError && error.status === 429;
      if (!limited || attempt >= RETRY_DELAYS_MS.length) throw error;
      await sleep(RETRY_DELAYS_MS[attempt] + Math.floor(Math.random() * 250));
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
