import { Connection, PublicKey } from "@solana/web3.js";
import { decodeMintAccount, type MintAuthorities } from "@/lib/solana/mint";

export function canonicalMint(value: string): string {
  try {
    return new PublicKey(value.trim()).toBase58();
  } catch {
    throw new Error("That does not look like a Solana address.");
  }
}

export async function readMintFromRpc(mint: string): Promise<MintAuthorities | null> {
  const rpc = process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
  const connection = new Connection(rpc, "confirmed");
  const info = await Promise.race([
    connection.getAccountInfo(new PublicKey(mint)),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("Solana RPC timed out.")), 8_000);
    }),
  ]);
  if (!info?.data) return null;
  return decodeMintAccount(info.data);
}
