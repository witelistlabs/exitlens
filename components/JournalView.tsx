"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import bs58 from "bs58";
import { CATEGORY_LABEL } from "@/lib/calc/categories";
import { journalHashPayload, type JournalEntry } from "@/lib/journal";
import { memoText, sha256Hex, signedMessage, stableStringify, MEMO_PROGRAM_ID } from "@/lib/decision";
import { formatUsd, formatWhen } from "@/lib/format";
import { JOURNAL_KEY } from "@/components/PlanView";
import { CategoryPill, Eyebrow, ghostButtonClass, Kind, PageHeader, Panel, Stat, Timestamp, TokenAvatar } from "@/components/ui";
import { maskOffensive } from "@/lib/moderation";
import { useRecent, useToken } from "@/components/state";

function useJournal(): [JournalEntry[], (next: JournalEntry[]) => void] {
  const raw = useSyncExternalStore(
    (onStoreChange) => {
      const handler = () => onStoreChange();
      window.addEventListener("exitlens-journal", handler);
      return () => window.removeEventListener("exitlens-journal", handler);
    },
    () => localStorage.getItem(JOURNAL_KEY) || "[]",
    () => "[]",
  );
  const entries = useMemo(() => {
    try {
      const parsed = JSON.parse(raw) as JournalEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [raw]);
  return [
    entries,
    (next: JournalEntry[]) => {
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("exitlens-journal"));
    },
  ];
}

export function JournalView() {
  const { publicKey, signMessage, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const [entries, write] = useJournal();
  const { detail: loadedToken } = useToken();
  const recent = useRecent();
  const imageFor = (mint: string): string | null =>
    (loadedToken?.mint === mint ? loadedToken.imageUrl : null) ?? recent.find((item) => item.mint === mint)?.imageUrl ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function replace(entry: JournalEntry) {
    write(entries.map((item) => (item.id === entry.id ? entry : item)));
  }

  async function hashOf(entry: JournalEntry) {
    return sha256Hex(stableStringify(journalHashPayload(entry)));
  }

  async function sign(entry: JournalEntry) {
    if (!publicKey || !signMessage) {
      setNote("Connect a wallet that can sign a message. Phantom, Solflare, and Mobile Wallet Adapter are supported. Signing does not move funds.");
      return;
    }
    setBusy(entry.id);
    setNote(null);
    try {
      const hash = await hashOf(entry);
      const message = signedMessage(hash);
      const signature = await signMessage(new TextEncoder().encode(message));
      replace({
        ...entry,
        signature: {
          publicKey: publicKey.toBase58(),
          signature: bs58.encode(signature),
          signedAt: new Date().toISOString(),
          message,
        },
      });
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The wallet did not sign the record.");
    } finally {
      setBusy(null);
    }
  }

  async function writeMemo(entry: JournalEntry) {
    if (!publicKey) {
      setNote("Connect a wallet on devnet to write the memo. This transaction does not move mainnet funds and it does not swap.");
      return;
    }
    setBusy(entry.id);
    setNote(null);
    try {
      const hash = await hashOf(entry);
      const instruction = new TransactionInstruction({
        programId: new PublicKey(MEMO_PROGRAM_ID),
        keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(memoText(hash), "utf8"),
      });
      const transaction = new Transaction().add(instruction);
      const signature = await sendTransaction(transaction, connection);
      replace({
        ...entry,
        memo: { signature, cluster: "devnet", savedAt: new Date().toISOString() },
      });
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The devnet memo was not sent.");
    } finally {
      setBusy(null);
    }
  }

  async function recheck(entry: JournalEntry) {
    setBusy(entry.id);
    setNote(null);
    try {
      const tokenResponse = await fetch(`/api/tokens/${encodeURIComponent(entry.token.mint)}`);
      const token = (await tokenResponse.json()) as {
        error?: string;
        demo?: boolean;
        referencePriceUsd?: number | null;
        concentration?: { totalUsd: number | null };
        decimals?: number | null;
      };
      if (!tokenResponse.ok) throw new Error(token.error || "Recheck failed.");
      const reference = token.referencePriceUsd;
      let sellProceeds: number | null = null;
      let fetchedAt = new Date().toISOString();
      if (reference != null && token.decimals != null) {
        const quoteResponse = await fetch("/api/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            mint: entry.token.mint,
            decimals: token.decimals,
            sizeUsd: entry.inputs.sizeUsd,
            referencePriceUsd: reference,
            slippageBps: Math.round(entry.inputs.slippageTolerancePercent * 100),
            referenceKind: "indicative_coingecko",
          }),
        });
        const ladder = (await quoteResponse.json()) as { error?: string; fetchedAt?: string; rungs?: { multiple: number; sell: { proceedsUsd: number | null } | null }[] };
        if (!quoteResponse.ok) throw new Error(ladder.error || "Quote recheck failed.");
        fetchedAt = ladder.fetchedAt || fetchedAt;
        sellProceeds = ladder.rungs?.find((rung) => rung.multiple === 1)?.sell?.proceedsUsd ?? null;
      }
      replace({
        ...entry,
        recheck: {
          fetchedAt,
          demo: Boolean(token.demo),
          priceUsd: token.referencePriceUsd ?? null,
          liquidityUsd: token.concentration?.totalUsd ?? null,
          sellProceedsUsd: sellProceeds,
        },
      });
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Recheck failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Journal"
        title="Paper records"
        description={<p className="max-w-xl">Each record keeps the inputs, quotes, and risk dimensions from the moment you saved it. Recheck compares liquidity, price, and the 1x sell quote with a fresh read. Nothing here is a trade.</p>}
        right={entries.length ? <span className="num rounded border border-line px-2 py-1 text-xs text-muted">{entries.length} {entries.length === 1 ? "record" : "records"}</span> : null}
      />
      {note ? <p className="rounded-md border border-line bg-panel px-4 py-3 text-sm text-muted">{note}</p> : null}
      {entries.length === 0 ? (
        <Panel className="py-10 text-center">
          <p className="text-sm text-muted">No paper records in this browser yet. Save one from the position planner.</p>
        </Panel>
      ) : null}
      {entries.map((entry) => {
        const savedProceeds = entry.ladder?.rungs.find((rung) => rung.multiple === 1)?.sell?.proceedsUsd ?? null;
        return (
          <Panel key={entry.id} as="article" flush>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <TokenAvatar symbol={maskOffensive(entry.token.symbol)} imageUrl={imageFor(entry.token.mint)} size={34} />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-medium">{maskOffensive(entry.token.symbol) || "Token"} <span className="font-normal text-muted">· {maskOffensive(entry.token.name) || entry.token.mint}</span></h2>
                  <p className="num truncate text-xs text-muted">{entry.token.mint}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <CategoryPill category={entry.overall} prefix="Overall" />
                <Kind kind={entry.demo ? "sample" : "observed"} />
                <Timestamp at={entry.savedAt} prefix="Saved" />
              </div>
            </div>
            <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="space-y-4">
                <div>
                  <Eyebrow>Maximum defensible position size at save</Eyebrow>
                  <p className="num mt-1.5 text-[24px] font-semibold">{entry.sizing.ok ? formatUsd(entry.sizing.finalNotionalUsd) : "Unavailable"}</p>
                  {entry.sizing.ok ? null : <p className="text-sm text-muted">{entry.sizing.reason}</p>}
                </div>
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Stat label="Size" value={formatUsd(entry.inputs.sizeUsd)} />
                  <Stat label="Equity" value={formatUsd(entry.inputs.equityUsd)} />
                  <Stat label="Risk" value={`${entry.inputs.riskPercent}%`} />
                  <Stat label="Entry" value={formatUsd(entry.inputs.entryPriceUsd)} />
                  <Stat label="Stop" value={formatUsd(entry.inputs.stopPriceUsd)} />
                  <Stat label="Reference" value={formatUsd(entry.referencePriceUsd)} />
                  <Stat label="Listed liquidity" value={formatUsd(entry.liquidityUsd)} />
                  <Stat label="1x sell proceeds" value={formatUsd(savedProceeds)} />
                </dl>
              </div>
              <div>
                <Eyebrow>Dimensions at save</Eyebrow>
                <ul className="mt-2 divide-y divide-line/70 text-xs">
                  {entry.dimensions.map((dimension) => (
                    <li key={dimension.id} className="flex items-start justify-between gap-3 py-2">
                      <span className="min-w-0">
                        <span className="block text-sm text-ink">{dimension.title}</span>
                        <span className="num block leading-5 text-muted">{dimension.supporting}</span>
                      </span>
                      <span className="shrink-0 text-sm">{dimension.category ? CATEGORY_LABEL[dimension.category] : "Unavailable"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {entry.recheck ? (
              <div className="mx-4 mb-4 rounded-md border border-line bg-bg-2 p-3 text-sm sm:mx-5">
                <p className="text-xs text-muted">Recheck {formatWhen(entry.recheck.fetchedAt)} {entry.recheck.demo ? "(sample)" : ""}</p>
                <div className="num mt-2 grid gap-1 sm:grid-cols-3">
                  <p><span className="text-muted">Price </span>{changeText(entry.referencePriceUsd, entry.recheck.priceUsd, formatUsd)}</p>
                  <p><span className="text-muted">Listed liquidity </span>{changeText(entry.liquidityUsd, entry.recheck.liquidityUsd, formatUsd)}</p>
                  <p><span className="text-muted">1x sell proceeds </span>{changeText(savedProceeds, entry.recheck.sellProceedsUsd, formatUsd)}</p>
                </div>
              </div>
            ) : null}
            {entry.signature || entry.memo ? (
              <div className="space-y-1 px-4 pb-4 sm:px-5">
                {entry.signature ? <p className="break-all text-xs text-muted">Signed by {entry.signature.publicKey} at {formatWhen(entry.signature.signedAt)}. Signature {entry.signature.signature}</p> : null}
                {entry.memo ? (
                  <p className="break-all text-xs text-muted">
                    Devnet memo <a className="underline" href={`https://explorer.solana.com/tx/${entry.memo.signature}?cluster=devnet`}>{entry.memo.signature}</a>
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3 sm:px-5">
              <button className={ghostButtonClass} disabled={busy === entry.id} onClick={() => void recheck(entry)}>Recheck now</button>
              <button className={ghostButtonClass} disabled={busy === entry.id} onClick={() => void sign(entry)}>Sign record hash</button>
              <button className={ghostButtonClass} disabled={busy === entry.id} onClick={() => void writeMemo(entry)}>Write devnet memo</button>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

function changeText(before: number | null, after: number | null, format: (value: number) => string) {
  if (before == null || after == null) return "Unavailable";
  const diff = after - before;
  const direction = diff > 0 ? "higher" : diff < 0 ? "lower" : "unchanged";
  if (direction === "unchanged") return `${format(after)}, unchanged`;
  return `${format(after)}, ${format(Math.abs(diff))} ${direction}`;
}
