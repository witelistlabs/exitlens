"use client";

import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import "@solana/wallet-adapter-react-ui/styles.css";
import { MarketState } from "@/components/state";

const DEVNET = process.env.NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL || "https://api.devnet.solana.com";

let mobileRegistered = false;

function WalletShell({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  useEffect(() => {
    if (mobileRegistered) return;
    mobileRegistered = true;
    void import("@solana-mobile/wallet-standard-mobile")
      .then(({ registerMwa }) => {
        registerMwa({
          appIdentity: {
            name: "ExitLens",
            uri: window.location.origin,
            icon: "/icon.svg",
          },
          chains: ["solana:devnet", "solana:mainnet"],
        });
      })
      .catch(() => {
        mobileRegistered = false;
      });
  }, []);

  return (
    <ConnectionProvider endpoint={DEVNET}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const ready = useIsClient();
  return <MarketState>{ready ? <WalletShell>{children}</WalletShell> : <div className="min-h-screen bg-bg" />}</MarketState>;
}
