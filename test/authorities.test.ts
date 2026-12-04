import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { authorityFromDecoded, decodeMintAccount, parseCoinGeckoAuthority } from "@/lib/solana/mint";

function mintBytes(mintAuthority: PublicKey | null, freezeAuthority: PublicKey | null, decimals: number, supply: bigint) {
  const data = new Uint8Array(82);
  const view = new DataView(data.buffer);
  view.setUint32(0, mintAuthority ? 1 : 0, true);
  if (mintAuthority) data.set(mintAuthority.toBytes(), 4);
  view.setBigUint64(36, supply, true);
  data[44] = decimals;
  view.setUint32(46, freezeAuthority ? 1 : 0, true);
  if (freezeAuthority) data.set(freezeAuthority.toBytes(), 50);
  return data;
}

describe("mint authorities", () => {
  it("decodes set and unset authorities from a mint account", () => {
    const mintAuthority = Keypair.generate().publicKey;
    const data = mintBytes(mintAuthority, null, 6, 1_000n);
    const decoded = decodeMintAccount(data);
    expect(decoded.mintAuthority).toBe(mintAuthority.toBase58());
    expect(decoded.freezeAuthority).toBeNull();
    expect(decoded.decimals).toBe(6);
    expect(decoded.supply).toBe(1_000n);
    expect(authorityFromDecoded(decoded.mintAuthority)).toBe("set");
    expect(authorityFromDecoded(decoded.freezeAuthority)).toBe("unset");
  });

  it("rejects a short account", () => {
    expect(() => decodeMintAccount(new Uint8Array(10))).toThrow(/82 bytes/);
  });

  it("maps CoinGecko authority strings without guessing", () => {
    expect(parseCoinGeckoAuthority("no")).toEqual({ state: "unset", address: null });
    expect(parseCoinGeckoAuthority("none")).toEqual({ state: "unset", address: null });
    expect(parseCoinGeckoAuthority(null)).toEqual({ state: "unknown", address: null });
    expect(parseCoinGeckoAuthority("yes")).toEqual({ state: "set", address: null });
    const address = Keypair.generate().publicKey.toBase58();
    expect(parseCoinGeckoAuthority(address)).toEqual({ state: "set", address });
    expect(parseCoinGeckoAuthority("mystery")).toEqual({ state: "unknown", address: null });
  });
});
