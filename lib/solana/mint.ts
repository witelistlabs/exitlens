import { PublicKey } from "@solana/web3.js";
import type { AuthorityState } from "@/lib/calc/categories";

export type MintAuthorities = {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  decimals: number;
  supply: bigint;
};

export function decodeMintAccount(data: Uint8Array): MintAuthorities {
  if (data.byteLength < 82) {
    throw new Error("Mint account is shorter than 82 bytes.");
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mintOption = view.getUint32(0, true);
  if (mintOption !== 0 && mintOption !== 1) {
    throw new Error("Mint authority option is not 0 or 1.");
  }
  const mintAuthority = mintOption === 1 ? new PublicKey(data.subarray(4, 36)).toBase58() : null;
  const supply = view.getBigUint64(36, true);
  const decimals = data[44] ?? 0;
  const freezeOption = view.getUint32(46, true);
  if (freezeOption !== 0 && freezeOption !== 1) {
    throw new Error("Freeze authority option is not 0 or 1.");
  }
  const freezeAuthority = freezeOption === 1 ? new PublicKey(data.subarray(50, 82)).toBase58() : null;
  return { mintAuthority, freezeAuthority, decimals, supply };
}

export function parseCoinGeckoAuthority(value: unknown): { state: AuthorityState; address: string | null } {
  if (typeof value !== "string") return { state: "unknown", address: null };
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "" || lower === "null") return { state: "unknown", address: null };
  if (lower === "no" || lower === "none" || lower === "false") return { state: "unset", address: null };
  if (lower === "yes" || lower === "true") return { state: "set", address: null };
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) return { state: "set", address: trimmed };
  return { state: "unknown", address: null };
}

export function authorityFromDecoded(address: string | null): AuthorityState {
  return address ? "set" : "unset";
}
