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
