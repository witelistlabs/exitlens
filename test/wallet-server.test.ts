import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mapMultiTokens, scanWallet, walletRpcUrl } from "@/lib/server/wallet";

const OWNER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

describe("wallet scan server", () => {
  let previousRpc: string | undefined;
  let previousDemo: string | undefined;
  beforeEach(() => {
    previousRpc = process.env.SOLANA_RPC_URL;
    previousDemo = process.env.DEMO_MODE;
  });
  afterEach(() => {
    if (previousRpc === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = previousRpc;
    process.env.DEMO_MODE = previousDemo;
  });

  it("fails honestly when SOLANA_RPC_URL is missing", async () => {
    delete process.env.SOLANA_RPC_URL;
    process.env.DEMO_MODE = "0";
    expect(() => walletRpcUrl()).toThrow(/SOLANA_RPC_URL is not set/);
    await expect(scanWallet(OWNER)).rejects.toMatchObject({ status: 503 });
  });

  it("does not read a real wallet in demo mode", async () => {
    process.env.DEMO_MODE = "1";
    await expect(scanWallet(OWNER)).rejects.toMatchObject({ status: 409, source: "demo" });
  });

  it("rejects an address that is not a public key", async () => {
    await expect(scanWallet("not-a-wallet")).rejects.toMatchObject({ status: 400 });
  });

  it("maps CoinGecko multi-token data and drops placeholder images", () => {
    const meta = mapMultiTokens({
      data: [
        { attributes: { address: "A1", symbol: "AAA", name: "Alpha", price_usd: "0.5", image_url: "missing.png", total_reserve_in_usd: "1200.5" } },
        { attributes: { address: "B1", symbol: "BBB", name: "Beta", price_usd: null, image_url: "https://coin-images.coingecko.com/b.png" } },
        { attributes: { symbol: "NOADDR" } },
      ],
    });
    expect(meta.A1).toEqual({ symbol: "AAA", name: "Alpha", imageUrl: null, priceUsd: 0.5, totalReserveUsd: 1200.5 });
    expect(meta.B1.priceUsd).toBeNull();
    expect(meta.B1.imageUrl).toBe("https://coin-images.coingecko.com/b.png");
    expect(Object.keys(meta)).toEqual(["A1", "B1"]);
  });
});

describe("wallet scan stays read-only", () => {
  const files = ["components/WalletView.tsx", "lib/wallet/holdings.ts", "lib/server/wallet.ts", "app/api/wallet/route.ts"];
  it.each(files)("%s never signs, sends or builds a transaction", (file) => {
    const source = readFileSync(join(process.cwd(), file), "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("*") && !line.trim().startsWith("//") && !line.trim().startsWith("/**"))
      .join("\n");
    expect(source).not.toMatch(/signMessage|signTransaction|signAllTransactions|sendTransaction|sendRawTransaction|new Transaction|VersionedTransaction|requestAirdrop/);
  });
});
