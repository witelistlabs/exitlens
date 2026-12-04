import { cached } from "@/lib/cache";
import { DataError } from "@/lib/errors";

const TTL_MS = 30_000;

function auth() {
  const tier = process.env.COINGECKO_API_TIER === "pro" ? "pro" : "demo";
  const key = process.env.COINGECKO_API_KEY?.trim() ?? "";
  if (tier === "pro") {
    return {
      baseUrl: "https://pro-api.coingecko.com/api/v3",
      header: "x-cg-pro-api-key",
      key,
    };
  }
  return {
    baseUrl: "https://api.coingecko.com/api/v3",
    header: "x-cg-demo-api-key",
    key,
  };
}

export async function cgGet(pathAndQuery: string): Promise<unknown> {
  const { baseUrl, header, key } = auth();
  if (!key) {
    throw new DataError("CoinGecko API key is not set. Add COINGECKO_API_KEY, or set DEMO_MODE=1.", 503, "coingecko");
  }
  const url = `${baseUrl}${pathAndQuery}`;
  return cached(url, TTL_MS, async () => {
    const response = await fetch(url, {
      headers: { accept: "application/json", [header]: key },
      cache: "no-store",
    });
    if (response.status === 429) {
      throw new DataError("CoinGecko rate limit reached. Wait a moment and try again.", 429, "coingecko");
    }
    if (response.status === 404) {
      throw new DataError("CoinGecko has no data for that request.", 404, "coingecko");
    }
    if (!response.ok) {
      const body = await response.text();
      throw new DataError(`CoinGecko returned ${response.status}. ${body.slice(0, 160)}`, response.status, "coingecko");
    }
    return response.json() as Promise<unknown>;
  });
}

export async function cgGetOptional(pathAndQuery: string): Promise<unknown | null> {
  try {
    return await cgGet(pathAndQuery);
  } catch (error) {
    if (error instanceof DataError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}
