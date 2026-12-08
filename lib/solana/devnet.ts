import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { MEMO_PROGRAM_ID, memoText } from "@/lib/decision";

/** Genesis hash of Solana devnet. A memo is only ever sent when the RPC reports this hash. */
export const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export const DEVNET_FAUCET_URL = "https://faucet.solana.com";

/** Throws unless the genesis hash is devnet's, so a mainnet RPC can never receive the memo. */
export function assertDevnetGenesis(genesisHash: string): void {
  if (genesisHash !== DEVNET_GENESIS_HASH) {
    throw new Error("The memo RPC is not Solana devnet, so nothing was sent. Set NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL to a devnet endpoint.");
  }
}

/** A one-instruction Memo transaction carrying the record hash. It moves no funds. */
export function buildMemoTransaction(feePayer: PublicKey, hash: string, recentBlockhash: string): Transaction {
  const instruction = new TransactionInstruction({
    programId: new PublicKey(MEMO_PROGRAM_ID),
    keys: [{ pubkey: feePayer, isSigner: true, isWritable: false }],
    data: Buffer.from(memoText(hash), "utf8"),
  });
  const transaction = new Transaction({ feePayer, recentBlockhash }).add(instruction);
  return transaction;
}

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

/**
 * A short message for a failed devnet memo, with the raw error kept for a disclosure.
 * A devnet refusal, an unfunded wallet, and insufficient lamports are named. Other simulation failures stay general.
 */
export function describeMemoFailure(error: unknown): { message: string; detail: string | null } {
  const messageText = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const logs = error && typeof error === "object" && "logs" in error && Array.isArray((error as { logs?: unknown }).logs)
    ? (error as { logs: unknown[] }).logs.filter((line): line is string => typeof line === "string")
    : [];
  const detail = [messageText, logs.length ? logs.join("\n") : ""].filter(Boolean).join("\n").trim();
  const haystack = detail.toLowerCase();
  const notDevnet = messageText.toLowerCase().includes("not solana devnet");
  const unfunded = haystack.includes("insufficient lamport") || haystack.includes("insufficient fund") || haystack.includes("no record of a prior credit") || haystack.includes("debit an account");
  const simulated = haystack.includes("simulation") || haystack.includes("blockhash");
  const message = notDevnet
    ? "The memo RPC is not Solana devnet, so nothing was sent."
    : unfunded
      ? "This wallet does not have enough devnet SOL for the memo fee."
      : simulated
        ? "The devnet memo was not sent. The transaction simulation failed."
        : "The devnet memo was not sent.";
  return { message, detail: detail && detail !== message ? detail : null };
}
