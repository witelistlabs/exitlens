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
import { Eyebrow, Kind, Panel, Timestamp } from "@/components/ui";
import { maskOffensive } from "@/lib/moderation";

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
    <div className="space-y-4">
      <header>
        <Eyebrow>Journal</Eyebrow>
        <h1 className="mt-1 text-xl font-medium">Paper records</h1>
        <p className="mt-1 max-w-xl text-sm text-muted">Each record keeps the inputs, quotes, and risk dimensions from the moment you saved it. Recheck compares liquidity, price, and the 1x sell quote with a fresh read. Nothing here is a trade.</p>
      </header>
      {note ? <p className="text-sm text-muted">{note}</p> : null}
      {entries.length === 0 ? <Panel><p className="text-sm text-muted">No paper records in this browser yet. Save one from the position planner.</p></Panel> : null}
      {entries.map((entry) => {
        const savedProceeds = entry.ladder?.rungs.find((rung) => rung.multiple === 1)?.sell?.proceedsUsd ?? null;
        return (
          <Panel key={entry.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-medium">{maskOffensive(entry.token.symbol) || "Token"} · {maskOffensive(entry.token.name) || entry.token.mint}</h2>
                <p className="num text-xs text-muted">{entry.token.mint}</p>
              </div>
              <div className="text-right">
                <Kind kind={entry.demo ? "sample" : "observed"} />
                <div className="mt-1"><Timestamp at={entry.savedAt} prefix="Saved" /></div>
              </div>
            </div>
            <p className="mt-3 text-sm">Overall label {entry.overall ? CATEGORY_LABEL[entry.overall] : "Unavailable"}</p>
            <p className="num text-sm text-muted">Size {formatUsd(entry.inputs.sizeUsd)} · Equity {formatUsd(entry.inputs.equityUsd)} · Risk {entry.inputs.riskPercent}% · Entry {formatUsd(entry.inputs.entryPriceUsd)} · Stop {formatUsd(entry.inputs.stopPriceUsd)}</p>
            <p className="num text-sm text-muted">Reference {formatUsd(entry.referencePriceUsd)} · Listed liquidity {formatUsd(entry.liquidityUsd)} · 1x sell proceeds {formatUsd(savedProceeds)}</p>
            <p className="mt-2 text-sm">{entry.sizing.ok ? `Maximum defensible position size at save ${formatUsd(entry.sizing.finalNotionalUsd)}.` : entry.sizing.reason}</p>
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {entry.dimensions.map((dimension) => (
                <li key={dimension.id}>{dimension.title}: {dimension.category ? CATEGORY_LABEL[dimension.category] : "Unavailable"}. {dimension.supporting}</li>
              ))}
            </ul>
            {entry.recheck ? (
              <div className="mt-3 border border-line p-3 text-sm">
                <p>Recheck {formatWhen(entry.recheck.fetchedAt)} {entry.recheck.demo ? "(sample)" : ""}</p>
                <p className="num">Price {changeText(entry.referencePriceUsd, entry.recheck.priceUsd, formatUsd)}</p>
                <p className="num">Listed liquidity {changeText(entry.liquidityUsd, entry.recheck.liquidityUsd, formatUsd)}</p>
                <p className="num">1x sell proceeds {changeText(savedProceeds, entry.recheck.sellProceedsUsd, formatUsd)}</p>
              </div>
            ) : null}
            {entry.signature ? <p className="mt-3 break-all text-xs text-muted">Signed by {entry.signature.publicKey} at {formatWhen(entry.signature.signedAt)}. Signature {entry.signature.signature}</p> : null}
            {entry.memo ? (
              <p className="mt-2 text-xs text-muted">
                Devnet memo <a className="underline" href={`https://explorer.solana.com/tx/${entry.memo.signature}?cluster=devnet`}>{entry.memo.signature}</a>
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="border border-line px-3 py-2 text-sm" disabled={busy === entry.id} onClick={() => void recheck(entry)}>Recheck now</button>
              <button className="border border-line px-3 py-2 text-sm" disabled={busy === entry.id} onClick={() => void sign(entry)}>Sign record hash</button>
              <button className="border border-line px-3 py-2 text-sm" disabled={busy === entry.id} onClick={() => void writeMemo(entry)}>Write devnet memo</button>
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
