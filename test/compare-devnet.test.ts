import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { costMultiple, COMPARE_DEEP, COMPARE_THIN } from "@/lib/compare";
import { MEMO_PROGRAM_ID, memoText, verifySignedMessage } from "@/lib/decision";
import { assertDevnetGenesis, buildMemoTransaction, DEVNET_GENESIS_HASH, explorerTxUrl } from "@/lib/solana/devnet";
import { quoteKey } from "@/lib/quotes/rungs";
import { sellQuoteKey } from "@/components/state";

describe("liquidity comparison", () => {
  it("compares two different real mints", () => {
    expect(COMPARE_DEEP.mint).not.toBe(COMPARE_THIN.mint);
    expect(() => new PublicKey(COMPARE_THIN.mint)).not.toThrow();
  });

  it("gives a ratio only when it means something", () => {
    expect(costMultiple(50, 450)).toBe(9);
    expect(costMultiple(null, 450)).toBeNull();
    expect(costMultiple(0.4, 450)).toBeNull();
    expect(costMultiple(60, 50)).toBeNull();
  });
});

describe("devnet memo", () => {
  const payer = new PublicKey("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM");

  it("only accepts the devnet genesis hash", () => {
    expect(() => assertDevnetGenesis(DEVNET_GENESIS_HASH)).not.toThrow();
    expect(() => assertDevnetGenesis("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")).toThrow(/not Solana devnet/);
  });

  it("builds a single memo instruction that moves no funds", () => {
    const transaction = buildMemoTransaction(payer, "abc123", "11111111111111111111111111111111");
    expect(transaction.instructions).toHaveLength(1);
    const [instruction] = transaction.instructions;
    expect(instruction.programId.toBase58()).toBe(MEMO_PROGRAM_ID);
    expect(Buffer.from(instruction.data).toString("utf8")).toBe(memoText("abc123"));
    expect(instruction.keys).toEqual([{ pubkey: payer, isSigner: true, isWritable: false }]);
    expect(transaction.feePayer?.toBase58()).toBe(payer.toBase58());
    expect(explorerTxUrl("sig")).toContain("cluster=devnet");
  });
});

describe("record signature check", () => {
  it("verifies an Ed25519 signature and rejects a changed message", async () => {
    const keys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
    const message = "ExitLens paper record\nabc";
    const signature = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, keys.privateKey, new TextEncoder().encode(message)));
    expect(await verifySignedMessage(publicKey, message, signature)).toBe(true);
    expect(await verifySignedMessage(publicKey, `${message}x`, signature)).toBe(false);
    expect(await verifySignedMessage(publicKey.slice(1), message, signature)).toBe(false);
  });
});

describe("shared quote store keys", () => {
  it("keeps sell-only entries apart from full ladders", () => {
    const params = { mint: "m", decimals: 6, sizeUsd: 1000, referencePriceUsd: 1, slippageBps: 100, referenceKind: "indicative_coingecko" as const };
    expect(sellQuoteKey(params)).not.toBe(quoteKey(params));
    expect(sellQuoteKey(params).endsWith(quoteKey(params))).toBe(true);
  });
});
