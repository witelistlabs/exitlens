import { describe, expect, it } from "vitest";
import { describeMemoFailure } from "@/lib/solana/devnet";

describe("devnet memo failures", () => {
  it("replaces an unfunded wallet error with a short message", () => {
    const raw = "Simulation failed. Message: Transaction simulation failed: Attempt to debit an account but found no record of a prior credit. Catch the `SendTransactionError` and call `getLogs()` on it for full details.";
    const result = describeMemoFailure(new Error(raw));
    expect(result.message).toBe("This wallet does not have enough devnet SOL for the memo fee.");
    expect(result.message).not.toMatch(/SendTransactionError/);
    expect(result.detail).toContain("SendTransactionError");
  });

  it("names insufficient lamports and keeps the logs for disclosure", () => {
    const error = Object.assign(new Error("failed to send transaction: Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1"), {
      logs: ["Program log: insufficient lamports"],
    });
    const result = describeMemoFailure(error);
    expect(result.message).toBe("This wallet does not have enough devnet SOL for the memo fee.");
    expect(result.detail).toContain("insufficient lamports");
  });

  it("uses a short message for other simulation failures", () => {
    const result = describeMemoFailure(new Error("Transaction simulation failed: Blockhash not found"));
    expect(result.message).toBe("The devnet memo was not sent. The transaction simulation failed.");
    expect(result.detail).toContain("Blockhash not found");
  });

  it("stays general when the failure is not a simulation", () => {
    expect(describeMemoFailure(new Error("Network request failed")).message).toBe("The devnet memo was not sent.");
  });

  it("says nothing was sent when the RPC is not devnet and keeps the rest for disclosure", () => {
    const error = Object.assign(
      new Error("The memo RPC is not Solana devnet, so nothing was sent. Set NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL to a devnet endpoint."),
      { logs: ["rpc log line"] },
    );
    const result = describeMemoFailure(error);
    expect(result.message).toBe("The memo RPC is not Solana devnet, so nothing was sent.");
    expect(result.detail).toContain("NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL");
    expect(result.detail).toContain("rpc log line");
  });
});
