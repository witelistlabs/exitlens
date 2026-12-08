"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, type PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { CATEGORY_LABEL } from "@/lib/calc/categories";
import { journalHashPayload, type JournalEntry } from "@/lib/journal";
import { sha256Hex, signedMessage, stableStringify, verifySignedMessage } from "@/lib/decision";
import { assertDevnetGenesis, buildMemoTransaction, describeMemoFailure, DEVNET_FAUCET_URL, explorerTxUrl } from "@/lib/solana/devnet";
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
  const { publicKey, signMessage, signTransaction } = useWallet();
  const { connection } = useConnection();
  const [entries, write] = useJournal();
  const { detail: loadedToken } = useToken();
  const recent = useRecent();
  const imageFor = (mint: string): string | null =>
    (loadedToken?.mint === mint ? loadedToken.imageUrl : null) ?? recent.find((item) => item.mint === mint)?.imageUrl ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [noteDetail, setNoteDetail] = useState<string | null>(null);
  function showNote(message: string | null, detail: string | null = null) {
    setNote(message);
    setNoteDetail(detail);
  }
  const devnet = useDevnetBalance(publicKey, connection);

  function replace(entry: JournalEntry) {
    write(entries.map((item) => (item.id === entry.id ? entry : item)));
  }

  async function hashOf(entry: JournalEntry) {
    return sha256Hex(stableStringify(journalHashPayload(entry)));
  }

  async function sign(entry: JournalEntry) {
    if (!publicKey || !signMessage) {
      showNote("Connect a wallet that can sign a message. Phantom, Solflare, and Mobile Wallet Adapter are supported. Signing does not move funds.");
      return;
    }
    setBusy(entry.id);
    showNote(null);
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
      showNote(error instanceof Error ? error.message : "The wallet did not sign the record.");
    } finally {
      setBusy(null);
    }
  }

  async function writeMemo(entry: JournalEntry) {
    if (!publicKey) {
      showNote("Connect a wallet to write the memo. It goes to Solana devnet only, it moves no mainnet funds and it does not swap.");
      return;
    }
    if (!signTransaction) {
      showNote("This wallet cannot sign a transaction here, so the devnet memo cannot be written.");
      return;
    }
    setBusy(entry.id);
    showNote(null);
    try {
      // Refuse anything that is not devnet before the wallet is asked to sign.
      assertDevnetGenesis(await connection.getGenesisHash());
      const lamports = await connection.getBalance(publicKey, "confirmed");
      if (lamports < 10_000) {
        showNote("This wallet does not have enough devnet SOL for the memo fee.");
        return;
      }
      const hash = await hashOf(entry);
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const signed = await signTransaction(buildMemoTransaction(publicKey, hash, blockhash));
      // Sent through the devnet connection checked above, never through the wallet's own network.
      const signature = await connection.sendRawTransaction(signed.serialize());
      await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
      replace({
        ...entry,
        memo: { signature, cluster: "devnet", savedAt: new Date().toISOString() },
      });
      devnet.refresh();
    } catch (error) {
      const failure = describeMemoFailure(error);
      showNote(failure.message, failure.detail);
    } finally {
      setBusy(null);
    }
  }

  async function recheck(entry: JournalEntry) {
    setBusy(entry.id);
    showNote(null);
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
      showNote(error instanceof Error ? error.message : "Recheck failed.");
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
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">Wallet for signing and the devnet memo</p>
            <p className="num mt-0.5 truncate text-sm">{publicKey ? publicKey.toBase58() : "Not connected. Use Select Wallet at the top."}</p>
            {publicKey ? <p className="num mt-0.5 text-xs text-muted">Devnet balance {devnet.lamports == null ? (devnet.error ? "unavailable" : "reading") : `${formatSol(devnet.lamports)} SOL`}</p> : null}
          </div>
          <a className="max-w-full break-all text-sm underline" href={DEVNET_FAUCET_URL} target="_blank" rel="noreferrer">{DEVNET_FAUCET_URL}</a>
        </div>
        <p className="mt-2 max-w-full text-xs leading-5 text-muted">
          Signing the record hash is an off-chain message and moves no funds. The memo is a devnet transaction only. ExitLens checks the RPC is devnet before the wallet is asked to sign. Devnet SOL for the fee comes from the public faucet at{" "}
          <a className="break-all underline" href={DEVNET_FAUCET_URL} target="_blank" rel="noreferrer">{DEVNET_FAUCET_URL}</a>.
        </p>
      </Panel>
      {note ? (
        <div className="rounded-md border border-line bg-panel px-4 py-3 text-sm text-muted">
          <p className="break-words">{note}</p>
          {noteDetail ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs">Technical detail</summary>
              <pre className="mt-2 whitespace-pre-wrap break-all font-sans text-xs">{noteDetail}</pre>
            </details>
          ) : null}
        </div>
      ) : null}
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
                {entry.signature ? (
                  <>
                    <p className="break-all text-xs text-muted">Signed by {entry.signature.publicKey} at {formatWhen(entry.signature.signedAt)}. Signature {entry.signature.signature}</p>
                    <SignatureCheck entry={entry} />
                  </>
                ) : null}
                {entry.memo ? (
                  <p className="break-all text-xs text-muted">
                    Devnet memo <a className="underline" href={explorerTxUrl(entry.memo.signature)} target="_blank" rel="noreferrer">{entry.memo.signature}</a>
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

function formatSol(lamports: number): string {
  return (lamports / LAMPORTS_PER_SOL).toLocaleString("en-GB", { maximumFractionDigits: 4 });
}

/** Reads the connected wallet's devnet balance, only after confirming the RPC is devnet. */
function useDevnetBalance(publicKey: PublicKey | null, connection: ReturnType<typeof useConnection>["connection"]) {
  const [state, setState] = useState<{ key: string; lamports: number | null; error: string | null } | null>(null);
  const [nonce, setNonce] = useState(0);
  const key = publicKey?.toBase58() ?? null;
  useEffect(() => {
    if (!publicKey || !key) return;
    let live = true;
    (async () => {
      try {
        assertDevnetGenesis(await connection.getGenesisHash());
        const lamports = await connection.getBalance(publicKey, "confirmed");
        if (live) setState({ key, lamports, error: null });
      } catch (error) {
        if (live) setState({ key, lamports: null, error: error instanceof Error ? error.message : "Balance unavailable." });
      }
    })();
    return () => {
      live = false;
    };
  }, [publicKey, key, connection, nonce]);
  const refresh = useCallback(() => setNonce((value) => value + 1), []);
  const current = state && state.key === key ? state : null;
  return { lamports: current?.lamports ?? null, error: current?.error ?? null, refresh };
}

/** Verifies a stored signature against the record as it is now. It only reads; it never signs. */
function SignatureCheck({ entry }: { entry: JournalEntry }) {
  const [result, setResult] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const signature = entry.signature;
  useEffect(() => {
    if (!signature) return;
    let live = true;
    (async () => {
      const hash = await sha256Hex(stableStringify(journalHashPayload(entry)));
      const matches = signature.message === signedMessage(hash);
      let valid = false;
      try {
        valid = await verifySignedMessage(bs58.decode(signature.publicKey), signature.message, bs58.decode(signature.signature));
      } catch {
        valid = false;
      }
      const text = !valid
        ? "The signature does not verify against the signed message."
        : matches
          ? "Signature verified: it matches this record's hash."
          : "Signature is valid, but the record no longer matches the signed hash.";
      if (live) setResult({ id: `${entry.id}:${signature.signature}`, text, ok: valid && matches });
    })();
    return () => {
      live = false;
    };
  }, [entry, signature]);
  if (!signature || !result || result.id !== `${entry.id}:${signature.signature}`) return null;
  return <p className={`text-xs ${result.ok ? "text-ink" : "text-warn"}`}>{result.ok ? "● " : "▲ "}{result.text}</p>;
}
