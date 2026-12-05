import { Connection, PublicKey } from "@solana/web3.js";
import { asNumber, asRecord, asString, usableImageUrl } from "@/lib/coingecko/map";
import { DataError, isDemoMode } from "@/lib/errors";
import { cgGetOptional } from "@/lib/server/coingecko";
import { maskOffensive } from "@/lib/moderation";
import { holdingsFromParsedAccounts, nativeSolHolding, valueBags, type Bag, type BagMeta, type Holding } from "@/lib/wallet/holdings";

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022_PROGRAM_ID = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const RPC_TIMEOUT_MS = 12_000;
/** CoinGecko's multi-token endpoint takes up to 30 addresses per call. */
const PRICE_BATCH = 30;
/** Mints priced per scan, so a wallet full of dust cannot fan out into many calls. */
const MAX_PRICED_MINTS = 90;

export type WalletScan = {
  owner: string;
  fetchedAt: string;
  bags: Bag[];
  /** Mints held but not priced because the wallet holds more than the scan prices. */
  skippedMints: number;
};

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new DataError(`${label} timed out.`, 504, "solana")), RPC_TIMEOUT_MS);
    }),
  ]);
}

/** The mainnet RPC for wallet reads. There is no fallback: a missing value is reported, not guessed. */
export function walletRpcUrl(): string {
  const rpc = process.env.SOLANA_RPC_URL?.trim();
  if (!rpc) {
    throw new DataError("SOLANA_RPC_URL is not set, so the wallet cannot be read. Nothing was scanned.", 503, "solana");
  }
  return rpc;
}

function ownerKey(value: string): PublicKey {
  try {
    return new PublicKey(value.trim());
  } catch {
    throw new DataError("That does not look like a Solana wallet address.", 400, "input");
  }
}

async function readHoldings(owner: PublicKey): Promise<Holding[]> {
  const connection = new Connection(walletRpcUrl(), "confirmed");
  try {
    // Read-only RPC calls. Nothing here builds, signs or sends a transaction.
    const [legacy, token2022, lamports] = await withTimeout(
      Promise.all([
        connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
        connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }),
        connection.getBalance(owner),
      ]),
      "Solana RPC",
    );
    const holdings = holdingsFromParsedAccounts([...legacy.value, ...token2022.value]);
    const sol = nativeSolHolding(lamports);
    return sol ? [sol, ...holdings.filter((holding) => holding.mint !== sol.mint)] : holdings;
  } catch (error) {
    if (error instanceof DataError) throw error;
    throw new DataError(`The Solana RPC did not return the wallet's token accounts. ${error instanceof Error ? error.message.slice(0, 160) : ""}`.trim(), 502, "solana");
  }
}

export function mapMultiTokens(payload: unknown): Record<string, BagMeta> {
  const out: Record<string, BagMeta> = {};
  const data = asRecord(payload)?.data;
  if (!Array.isArray(data)) return out;
  for (const item of data) {
    const attrs = asRecord(asRecord(item)?.attributes);
    const address = asString(attrs?.address);
    if (!attrs || !address) continue;
    out[address] = {
      symbol: maskOffensive(asString(attrs.symbol)),
      name: maskOffensive(asString(attrs.name)),
      imageUrl: usableImageUrl(asString(attrs.image_url)),
      priceUsd: asNumber(attrs.price_usd),
      totalReserveUsd: asNumber(attrs.total_reserve_in_usd),
    };
  }
  return out;
}

export async function scanWallet(ownerInput: string): Promise<WalletScan> {
  const owner = ownerKey(ownerInput);
  if (isDemoMode()) {
    throw new DataError("Demo mode serves recorded sample data only, so it does not read a real wallet. Run with live data to scan.", 409, "demo");
  }
  const holdings = await readHoldings(owner);
  const priced = holdings.slice(0, MAX_PRICED_MINTS);
  const meta: Record<string, BagMeta> = {};
  for (let index = 0; index < priced.length; index += PRICE_BATCH) {
    const batch = priced.slice(index, index + PRICE_BATCH).map((holding) => holding.mint);
    const payload = await cgGetOptional(`/onchain/networks/solana/tokens/multi/${batch.join(",")}`);
    Object.assign(meta, mapMultiTokens(payload));
  }
  return {
    owner: owner.toBase58(),
    fetchedAt: new Date().toISOString(),
    bags: valueBags(priced, meta),
    skippedMints: holdings.length - priced.length,
  };
}
