"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { formatBps, formatNumber, formatPct, formatUsd, formatUsdShort, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { exitHref } from "@/lib/page-query";
import { bagCost, bagQuotePlan, EXAMPLE_WALLET_ADDRESS, MAX_QUOTED_BAGS, totalShortfall, type Bag, type BagQuotePlan } from "@/lib/wallet/holdings";
import { useQuotes, useSellQuote } from "@/components/state";
import { Eyebrow, ghostButtonClass, inputClass, Kind, PageHeader, Panel, Skeleton, Stat, Timestamp, TokenAvatar, ToleranceTag, buttonClass } from "@/components/ui";

type Scan = { owner: string; fetchedAt: string; bags: Bag[]; skippedMints: number };

function validAddress(value: string): string | null {
  try {
    return new PublicKey(value.trim()).toBase58();
  } catch {
    return null;
  }
}

/**
 * Read-only wallet scan. This view only reads the connected wallet's public key. It never
 * calls signMessage, signTransaction or sendTransaction, and it builds no transaction.
 */
export function WalletView() {
  const { publicKey, connected } = useWallet();
  const { tolerancePercent } = useQuotes();
  const connectedAddress = connected && publicKey ? publicKey.toBase58() : null;
  const [typed, setTyped] = useState("");
  const [pasted, setPasted] = useState<string | null>(null);
  const owner = pasted ?? connectedAddress;
  const [scan, setScan] = useState<Scan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetch(`/api/wallet?owner=${encodeURIComponent(owner)}`, { signal: controller.signal })
        .then(async (response) => {
          const body = (await response.json()) as Scan & { error?: string };
          if (!response.ok) throw new Error(body.error || "The wallet scan failed.");
          setScan(body);
        })
        .catch((reason: unknown) => {
          if (controller.signal.aborted) return;
          setScan(null);
          setError(reason instanceof Error ? reason.message : "The wallet scan failed.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [owner, nonce]);

  const current = scan && scan.owner === owner ? scan : null;
  const quoted = useMemo(() => (current ? current.bags.filter((bag) => bag.valueUsd != null).slice(0, MAX_QUOTED_BAGS) : []), [current]);
  const rest = useMemo(() => (current ? current.bags.filter((bag) => !quoted.includes(bag)) : []), [current, quoted]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const address = validAddress(typed);
    if (!address) {
      setError("That does not look like a Solana wallet address.");
      return;
    }
    setPasted(address);
  }

  function tryExample() {
    setError(null);
    setTyped(EXAMPLE_WALLET_ADDRESS);
    setPasted(EXAMPLE_WALLET_ADDRESS);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Wallet scan"
        title="Exit cost for every bag"
        description={<p className="max-w-xl">Read-only. ExitLens reads the public address and its token balances. This page never asks the wallet to sign or send anything.</p>}
        right={current ? <Timestamp at={current.fetchedAt} prefix="Balances read" /> : null}
      />
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Eyebrow>Address</Eyebrow>
            <p className="num mt-1 truncate text-sm">{owner ? owner : "Connect a wallet, or paste a public address."}</p>
            {pasted && connectedAddress && pasted !== connectedAddress ? <p className="mt-0.5 text-xs text-muted">Showing the pasted address, not the connected wallet.</p> : null}
            {owner === EXAMPLE_WALLET_ADDRESS ? <p className="mt-0.5 text-xs text-muted">Example public address.</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pasted ? <button type="button" className={ghostButtonClass} onClick={() => { setPasted(null); setTyped(""); }}>{connectedAddress ? "Use connected wallet" : "Clear"}</button> : null}
            {owner ? <button type="button" className={ghostButtonClass} disabled={loading} onClick={() => setNonce((value) => value + 1)}>Rescan</button> : null}
          </div>
        </div>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={submit}>
          <label className="sr-only" htmlFor="wallet-address">Public wallet address</label>
          <input id="wallet-address" className={`${inputClass} min-w-0 flex-1 py-2 text-sm`} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Public wallet address" autoCapitalize="off" autoCorrect="off" />
          <button type="submit" className={buttonClass}>Scan</button>
          <button type="button" className={ghostButtonClass} onClick={tryExample}>Try an example wallet</button>
        </form>
        <p className="mt-2 text-xs leading-5 text-muted">Example public address. ExitLens reads it and does not ask for a signature.</p>
      </Panel>

      {error ? <p className="rounded-md border border-warn/40 bg-panel px-4 py-3 text-sm text-warn">{error}</p> : null}
      {loading && !current ? (
        <Panel>
          <div className="space-y-2" aria-busy="true" aria-label="Reading wallet balances">
            {[0, 1, 2, 3].map((key) => <Skeleton key={key} className="h-10" />)}
          </div>
        </Panel>
      ) : null}
      {current ? <BagTable bags={quoted} rest={rest} skipped={current.skippedMints} tolerancePercent={tolerancePercent} /> : null}
      <p className="text-xs leading-5 text-muted">
        Each bag is quoted as one sell of the whole balance to USDC, sized at the CoinGecko on-chain price. Jupiter quotes are point-in-time estimates, not a guarantee of execution. The {MAX_QUOTED_BAGS} largest priced bags are quoted. Information only, not advice to trade.
      </p>
    </div>
  );
}

function BagTable({ bags, rest, skipped, tolerancePercent }: { bags: Bag[]; rest: Bag[]; skipped: number; tolerancePercent: number }) {
  const { sellQuoteFor } = useQuotes();
  const plans = bags.map((bag) => ({ bag, plan: bagQuotePlan(bag, tolerancePercent) }));
  const costs = plans.map(({ plan }) => {
    if (!plan.ok) return null;
    const state = sellQuoteFor(plan.params);
    return state?.status === "done" ? bagCost(plan.params.sizeUsd, state.rung, tolerancePercent) : null;
  });
  const shortfall = totalShortfall(costs);
  const pastCount = costs.filter((cost) => cost?.past).length;
  const valued = bags.reduce((sum, bag) => sum + (bag.valueUsd ?? 0), 0);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Priced bags" value={formatNumber(bags.length, 0)} sub={`Worth ${formatUsdShort(valued)}`} />
        <Stat label="Quoted shortfall" value={shortfall.counted ? formatUsd(shortfall.usd) : "Quoting"} sub={`Across ${shortfall.counted} of ${plans.filter((item) => item.plan.ok).length} quoted bags`} />
        <Stat label="Past your tolerance" value={<span className={pastCount ? "text-warn" : ""}>{formatNumber(pastCount, 0)}</span>} sub={`Tolerance ${formatPct(tolerancePercent)}`} />
        <Stat label="Not priced" value={formatNumber(rest.length + skipped, 0)} sub="Listed, not quoted" />
      </dl>
      <Panel flush>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div>
            <Eyebrow>Exit cost per bag</Eyebrow>
            <p className="mt-0.5 text-sm font-medium">Sell the whole bag to USDC</p>
          </div>
          <Kind kind="live_executable" />
        </div>
        {bags.length === 0 ? <p className="px-4 py-6 text-sm text-muted sm:px-5">No priced token balances were found for this address.</p> : null}
        <ul className="divide-y divide-line">
          {plans.map(({ bag, plan }) => (
            <BagRow key={bag.mint} bag={bag} plan={plan} tolerancePercent={tolerancePercent} />
          ))}
        </ul>
        {rest.length ? (
          <details className="border-t border-line px-4 py-3 sm:px-5">
            <summary className="cursor-pointer text-xs text-muted">{rest.length} more {rest.length === 1 ? "balance" : "balances"} without a CoinGecko price or past the first {MAX_QUOTED_BAGS}</summary>
            <ul className="mt-2 space-y-1">
              {rest.map((bag) => (
                <li key={bag.mint} className="num flex justify-between gap-3 text-xs text-muted">
                  <span className="truncate">{maskOffensive(bag.symbol) || shortMint(bag.mint)}</span>
                  <span>{formatNumber(bag.amount, 4)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Panel>
    </>
  );
}

function BagRow({ bag, plan, tolerancePercent }: { bag: Bag; plan: BagQuotePlan; tolerancePercent: number }) {
  const { state, refresh } = useSellQuote(plan.ok ? plan.params : null);
  const cost = plan.ok && state?.status === "done" ? bagCost(plan.params.sizeUsd, state.rung, tolerancePercent) : null;
  const status = !plan.ok ? null : !state || state.status === "pending" ? "pending" : cost ? (cost.past ? "past" : "inside") : "unavailable";
  const reason = !plan.ok ? plan.reason : state?.status === "error" ? state.error : state?.status === "done" && !state.rung.sell ? state.rung.sellError : null;
  const symbol = maskOffensive(bag.symbol) || shortMint(bag.mint);
  const name = maskOffensive(bag.name);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,0.8fr))_auto] sm:px-5">
      <div className="order-1 flex min-w-0 items-center gap-3">
        <TokenAvatar symbol={symbol} imageUrl={bag.imageUrl} size={30} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{symbol} {name && name.toLowerCase() !== symbol.toLowerCase() ? <span className="font-normal text-muted">{name}</span> : null}</p>
          <p className="num truncate text-xs text-muted">
            {formatNumber(bag.amount, bag.amount >= 1000 ? 0 : 4)} · {formatUsdShort(bag.valueUsd)} · <Link className="underline hover:text-ink" href={exitHref(bag.mint, bag.valueUsd)}>Check exit</Link>
          </p>
        </div>
      </div>
      <div className="order-2 text-right sm:order-5">
        {status ? <ToleranceTag status={status} short /> : <span className="text-xs text-muted">Not quoted</span>}
      </div>
      <Cell order="order-3 sm:order-2" label="Exit cost" value={cost ? formatBps(cost.reading.bindingBps) : status === "pending" ? "…" : "n/a"} tone={cost?.past ? "text-warn" : "text-ink"} />
      <Cell order="order-4 sm:order-3" label="Shortfall" value={cost ? formatUsd(cost.reading.shortfallUsd) : status === "pending" ? "…" : "n/a"} />
      <Cell order="order-5 sm:order-4" label="Quoted proceeds" value={cost ? formatUsd(cost.proceedsUsd) : status === "pending" ? "…" : "n/a"} />
      {reason ? <p className="order-6 col-span-full text-xs text-muted">{reason}{plan.ok && state?.status === "error" ? <> <button type="button" className="text-ink underline" onClick={refresh}>Retry</button></> : null}</p> : null}
    </li>
  );
}

function Cell({ label, value, tone = "text-ink", order }: { label: string; value: string; tone?: string; order: string }) {
  return (
    <div className={`${order} col-span-full flex items-baseline justify-between gap-2 sm:col-span-1 sm:block sm:text-right`}>
      <span className="text-xs text-muted sm:block">{label}</span>
      <span className={`num text-sm ${tone}`}>{value}</span>
    </div>
  );
}
