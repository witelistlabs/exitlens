import { sellCostReading, type SellCostReading } from "@/lib/calc/costs";
import { pastTolerance } from "@/lib/calc/tolerance";
import type { QuoteParams } from "@/lib/quotes/rungs";
import type { QuoteRung } from "@/lib/types";
import { USDC_MINT } from "@/lib/calc/slippage";

/** Wrapped SOL. Native SOL is quoted through this mint. */
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Bags worth less than this are listed but not quoted. */
export const MIN_QUOTE_USD = 1;

/** The quote route accepts sizes up to this. Larger bags are not quoted rather than quoted short. */
export const MAX_QUOTE_USD = 10_000_000;

/** How many of the largest priced bags get a sell quote. */
export const MAX_QUOTED_BAGS = 12;

/** A known public address for the wallet scan example. It is read only. */
export const EXAMPLE_WALLET_ADDRESS = "ASTyfSima4LLAdDgoFGkgqoKowG1LZFDr9fAQrg7iaJZ";

export type Holding = {
  mint: string;
  /** Raw base units, summed across token accounts for the same mint. */
  amountRaw: string;
  decimals: number;
  amount: number;
};

/**
 * Sums parsed SPL token accounts by mint. Zero balances are dropped, and so are accounts
 * with no decimals and a balance of one, which are almost always NFTs rather than bags.
 */
export function holdingsFromParsedAccounts(accounts: unknown[]): Holding[] {
  const byMint = new Map<string, { raw: bigint; decimals: number }>();
  for (const account of accounts) {
    const info = (account as { account?: { data?: { parsed?: { info?: unknown } } } })?.account?.data?.parsed?.info as
      | { mint?: unknown; tokenAmount?: { amount?: unknown; decimals?: unknown } }
      | undefined;
    const mint = typeof info?.mint === "string" ? info.mint : null;
    const rawText = typeof info?.tokenAmount?.amount === "string" ? info.tokenAmount.amount : null;
    const decimals = typeof info?.tokenAmount?.decimals === "number" ? info.tokenAmount.decimals : null;
    if (!mint || rawText == null || decimals == null || !/^\d+$/.test(rawText)) continue;
    const raw = BigInt(rawText);
    if (raw === BigInt(0)) continue;
    const existing = byMint.get(mint);
    byMint.set(mint, { raw: (existing?.raw ?? BigInt(0)) + raw, decimals });
  }
  const holdings: Holding[] = [];
  for (const [mint, { raw, decimals }] of byMint) {
    if (decimals === 0 && raw === BigInt(1)) continue;
    holdings.push({ mint, amountRaw: raw.toString(), decimals, amount: rawToAmount(raw, decimals) });
  }
  return holdings;
}

/** Native SOL as a holding of the wrapped SOL mint, or null for an empty balance. */
export function nativeSolHolding(lamports: number): Holding | null {
  if (!Number.isFinite(lamports) || lamports <= 0) return null;
  const raw = BigInt(Math.floor(lamports));
  return { mint: WSOL_MINT, amountRaw: raw.toString(), decimals: 9, amount: rawToAmount(raw, 9) };
}

function rawToAmount(raw: bigint, decimals: number): number {
  const scale = BigInt(10) ** BigInt(decimals);
  const whole = raw / scale;
  const fraction = raw % scale;
  return Number(whole) + (decimals > 0 ? Number(fraction) / Number(scale) : 0);
}

export type BagMeta = {
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  priceUsd: number | null;
  totalReserveUsd: number | null;
};

export type Bag = Holding &
  BagMeta & {
    /** Amount times the CoinGecko on-chain price. Null when there is no price. */
    valueUsd: number | null;
  };

/** Joins prices to holdings and sorts priced bags by value, largest first. Unpriced bags go last. */
export function valueBags(holdings: Holding[], meta: Record<string, BagMeta | undefined>): Bag[] {
  const bags = holdings.map((holding): Bag => {
    const info = meta[holding.mint];
    const priceUsd = info?.priceUsd != null && Number.isFinite(info.priceUsd) && info.priceUsd > 0 ? info.priceUsd : null;
    return {
      ...holding,
      symbol: info?.symbol ?? null,
      name: info?.name ?? null,
      imageUrl: info?.imageUrl ?? null,
      priceUsd,
      totalReserveUsd: info?.totalReserveUsd ?? null,
      valueUsd: priceUsd != null ? holding.amount * priceUsd : null,
    };
  });
  return bags.sort((a, b) => {
    if (a.valueUsd == null && b.valueUsd == null) return a.mint.localeCompare(b.mint);
    if (a.valueUsd == null) return 1;
    if (b.valueUsd == null) return -1;
    return b.valueUsd - a.valueUsd;
  });
}

export type BagQuotePlan = { ok: true; params: QuoteParams } | { ok: false; reason: string };

/**
 * The quote request for selling the whole bag, through the same quote route the rest of the
 * app uses. The size is the bag value at the reference price, so the token amount quoted is
 * the bag itself.
 */
export function bagQuotePlan(bag: Bag, tolerancePercent: number): BagQuotePlan {
  if (bag.mint === USDC_MINT) return { ok: false, reason: "USDC is the quote currency, so there is no exit to quote." };
  if (bag.priceUsd == null || bag.valueUsd == null) return { ok: false, reason: "No CoinGecko price, so the bag cannot be sized." };
  if (bag.valueUsd < MIN_QUOTE_USD) return { ok: false, reason: "Under US$1, not quoted." };
  if (bag.valueUsd > MAX_QUOTE_USD) return { ok: false, reason: "Above the 10,000,000 USD quote limit, not quoted." };
  return {
    ok: true,
    params: {
      mint: bag.mint,
      decimals: bag.decimals,
      sizeUsd: Math.round(bag.valueUsd * 100) / 100,
      referencePriceUsd: bag.priceUsd,
      slippageBps: Math.max(0, Math.min(10_000, Math.round(tolerancePercent * 100))),
      referenceKind: "indicative_coingecko",
    },
  };
}

export type BagCost = {
  reading: SellCostReading;
  proceedsUsd: number | null;
  past: boolean;
};

/** Exit cost for one bag from its 1x sell quote, with the existing cost and tolerance rules. */
export function bagCost(sizeUsd: number, rung: QuoteRung, tolerancePercent: number): BagCost | null {
  const sell = rung.sell;
  if (!sell) return null;
  return {
    reading: sellCostReading({
      sizeUsd,
      proceedsUsd: sell.proceedsUsd,
      slippagePercent: sell.slippageVsReferencePercent,
      adverseImpactPercent: sell.adverseImpactPercent,
      feeBps: sell.feeBps,
    }),
    proceedsUsd: sell.proceedsUsd,
    past: pastTolerance(sell.slippageVsReferencePercent, sell.adverseImpactPercent, tolerancePercent),
  };
}

/** Total quoted shortfall across bags that have a reading. */
export function totalShortfall(costs: Array<BagCost | null>): { usd: number; counted: number } {
  let usd = 0;
  let counted = 0;
  for (const cost of costs) {
    if (cost?.reading.shortfallUsd == null) continue;
    usd += cost.reading.shortfallUsd;
    counted += 1;
  }
  return { usd, counted };
}
