import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { compareHeadline, costMultiple, COMPARE_DEEP, COMPARE_THIN } from "@/lib/compare";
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

describe("comparison headline", () => {
  const bonk = (bps: number, past = false) => ({ symbol: "Bonk", bps, past });
  const atlas = (bps: number, past = true) => ({ symbol: "ATLAS", bps, past });

  it("states the contrast without a ratio when one side is zero", () => {
    expect(compareHeadline(bonk(0), atlas(230), "US$1,000", "1%")).toBe(
      "Selling US$1,000 of ATLAS costs 230 bps, against 0 bps for Bonk. ATLAS is past your 1% tolerance; Bonk is inside it.",
    );
    expect(compareHeadline(bonk(0.4), atlas(230), "US$1,000", "1%")).not.toMatch(/times|close|misleading/);
  });

  it("adds a stable multiple and both costs when the cheaper side is not near zero", () => {
    expect(compareHeadline(bonk(5.4), atlas(247), "US$1,000", "1%")).toBe(
      "Selling US$1,000 of ATLAS costs 247 bps, 46 times the 5.4 bps for Bonk. ATLAS is past your 1% tolerance; Bonk is inside it.",
    );
  });

  it("names the more expensive side first whichever it is", () => {
    expect(compareHeadline(bonk(80, false), atlas(20, false), "US$500", "1%")).toBe("Selling US$500 of Bonk costs 80 bps, 4 times the 20 bps for ATLAS.");
  });

  it("reports both past tolerance", () => {
    expect(compareHeadline(bonk(150, true), atlas(600, true), "US$5,000", "1%")).toMatch(/Both are past your 1% tolerance\.$/);
  });

  it("keeps the near-tie wording only for a genuine near-tie", () => {
    expect(compareHeadline(bonk(40), atlas(44, false), "US$1,000", "1%")).toMatch(/costs are close: Bonk 40 bps and ATLAS 44 bps/);
    expect(compareHeadline(bonk(1), atlas(3, false), "US$1,000", "1%")).toMatch(/costs are close/);
    expect(compareHeadline(bonk(98), atlas(103), "US$1,000", "1%")).not.toMatch(/close/);
  });
});
