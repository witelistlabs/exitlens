"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Category } from "@/lib/calc/categories";
import { formatUsd, formatWhen, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { CategoryText, Eyebrow, Field, inputClass, Panel, Skeleton, Timestamp } from "@/components/ui";
import { RECENT_KEY, useToken, type RecentToken } from "@/components/state";
import type { MarketRow } from "@/lib/types";

type SortKey = "asset" | "price" | "liquidity" | "volume" | "band";

const BAND_RANK: Record<Category, number> = { low: 0, moderate: 1, elevated: 2, high: 3 };

function sortRows(rows: MarketRow[], key: SortKey, direction: 1 | -1) {
  return [...rows].sort((a, b) => {
    const value = (row: MarketRow) => {
      if (key === "asset") return (row.symbol || row.name || "").toLowerCase();
      if (key === "price") return row.priceUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "liquidity") return row.liquidityUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "volume") return row.volume24hUsd ?? Number.NEGATIVE_INFINITY;
      return row.liquidityBand ? BAND_RANK[row.liquidityBand] : Number.NEGATIVE_INFINITY;
    };
    const left = value(a);
    const right = value(b);
    if (typeof left === "string" && typeof right === "string") return left.localeCompare(right) * direction;
    return ((left as number) - (right as number)) * direction;
  });
}

function useRecent() {
  const raw = useSyncExternalStore(
    (onStoreChange) => {
      const handler = () => onStoreChange();
      window.addEventListener("exitlens-recent", handler);
      return () => window.removeEventListener("exitlens-recent", handler);
    },
    () => localStorage.getItem(RECENT_KEY) || "[]",
    () => "[]",
  );
  return useMemo(() => {
    try {
      const parsed = JSON.parse(raw) as RecentToken[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [raw]);
}

export function DiscoverView() {
  const router = useRouter();
  const { load } = useToken();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<MarketRow[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [searchAt, setSearchAt] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [rows, setRows] = useState<MarketRow[]>([]);
  const [trendingAt, setTrendingAt] = useState<string | null>(null);
  const [trendingMessage, setTrendingMessage] = useState<string | null>(null);
  const [trendingDemo, setTrendingDemo] = useState<boolean | null>(null);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const recent = useRecent();
  const [sortKey, setSortKey] = useState<SortKey>("liquidity");
  const [direction, setDirection] = useState<1 | -1>(-1);

  useEffect(() => {
    let cancel = false;
    void fetch("/api/trending")
      .then(async (response) => {
        const body = (await response.json()) as { rows?: MarketRow[]; fetchedAt?: string; message?: string | null; error?: string; demo?: boolean };
        if (cancel) return;
        if (!response.ok) throw new Error(body.error || "Trending pools failed.");
        setRows(body.rows ?? []);
        setTrendingAt(body.fetchedAt ?? null);
        setTrendingMessage(body.message ?? null);
        setTrendingDemo(Boolean(body.demo));
      })
      .catch((error: unknown) => {
        if (!cancel) setTrendingError(error instanceof Error ? error.message : "Trending pools failed.");
      })
      .finally(() => {
        if (!cancel) setTrendingLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, []);

  async function onSearch(event: React.FormEvent) {
    event.preventDefault();
    setSearching(true);
    setSearchError(null);
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
      const body = (await response.json()) as { hits?: MarketRow[]; fetchedAt?: string; message?: string | null; error?: string };
      if (!response.ok) throw new Error(body.error || "Search failed.");
      setHits(body.hits ?? []);
      setSearchAt(body.fetchedAt ?? null);
      setSearchMessage(body.message ?? null);
    } catch (error) {
      setHits([]);
      setSearchError(error instanceof Error ? error.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }

  function openMint(mint: string) {
    void load(mint);
    router.push(`/risk?mint=${encodeURIComponent(mint)}`);
  }

  function toggle(key: SortKey) {
    if (sortKey === key) setDirection((value) => (value === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setDirection(key === "asset" ? 1 : -1);
    }
  }

  const trending = useMemo(() => sortRows(rows, sortKey, direction), [rows, sortKey, direction]);

  return (
    <div className="space-y-4">
      <header>
        <Eyebrow>Discover</Eyebrow>
        <h1 className="mt-1 text-xl font-medium">Search a Solana token</h1>
        <p className="mt-1 max-w-xl text-sm text-muted">Name, symbol, or mint address. The check informs you. It does not tell you to trade.</p>
      </header>
      <form onSubmit={onSearch} className="border border-line bg-elevated p-4">
        <Field label="Token">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="SAMPLE, symbol, or mint" autoCapitalize="off" autoCorrect="off" />
            <button className="bg-accent px-4 py-2 text-sm font-semibold text-bg" type="submit">
              Search
            </button>
          </div>
        </Field>
      </form>
      {searching ? <Skeleton className="h-16" /> : null}
      {searchError ? <p className="text-sm text-danger">{searchError}</p> : null}
      {hits.length > 0 || searchMessage ? (
        <Panel>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium">Search results</h2>
            <Timestamp at={searchAt} />
          </div>
          {searchMessage ? <p className="text-sm text-muted">{searchMessage}</p> : null}
          <RowList rows={hits} onOpen={openMint} />
        </Panel>
      ) : null}
      <Panel>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium">{trendingDemo ? "Recorded sample pools" : "Trending Solana pools"}</h2>
            <p className="text-xs text-muted">
              {trendingDemo
                ? "Recorded sample list. The liquidity band uses the liquidity figure in the row."
                : "CoinGecko on-chain trending list, 24h. The liquidity band uses the liquidity figure in the row."}
            </p>
          </div>
          <Timestamp at={trendingAt} />
        </div>
        {trendingMessage ? <p className="mb-3 text-sm text-muted">{trendingMessage}</p> : null}
        {trendingError ? <p className="text-sm text-danger">{trendingError}</p> : null}
        {trendingLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <SortHead label="Asset" active={sortKey === "asset"} onClick={() => toggle("asset")} />
                    <SortHead label="Price" active={sortKey === "price"} onClick={() => toggle("price")} />
                    <SortHead label="Liquidity" active={sortKey === "liquidity"} onClick={() => toggle("liquidity")} />
                    <SortHead label="24h volume" active={sortKey === "volume"} onClick={() => toggle("volume")} />
                    <SortHead label="Liquidity band" active={sortKey === "band"} onClick={() => toggle("band")} />
                  </tr>
                </thead>
                <tbody>
                  {trending.map((row) => (
                    <tr key={row.id} className="border-t border-line">
                      <td className="py-2">
                        <button className="text-left" onClick={() => openMint(row.mint)}>
                          <span className="block">{maskOffensive(row.symbol) || "Unknown"} · {maskOffensive(row.name) || shortMint(row.mint)}</span>
                          <span className="text-xs text-muted">{row.dex || "DEX unavailable"}{row.poolName ? ` · ${maskOffensive(row.poolName)}` : ""}</span>
                        </button>
                      </td>
                      <td className="num py-2">{formatUsd(row.priceUsd)}</td>
                      <td className="num py-2">{formatUsd(row.liquidityUsd)}</td>
                      <td className="num py-2">{formatUsd(row.volume24hUsd)}</td>
                      <td className="py-2"><CategoryText category={row.liquidityBand} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 md:hidden">
              {trending.map((row) => (
                <button key={row.id} className="block w-full border border-line bg-bg p-3 text-left" onClick={() => openMint(row.mint)}>
                  <span className="block text-sm">{maskOffensive(row.symbol) || "Unknown"} · {row.dex || "DEX unavailable"}</span>
                  <span className="num mt-1 block text-xs text-muted">Price {formatUsd(row.priceUsd)} · Liquidity {formatUsd(row.liquidityUsd)} · 24h {formatUsd(row.volume24hUsd)}</span>
                  <span className="mt-1 block text-xs">Liquidity band <CategoryText category={row.liquidityBand} /></span>
                </button>
              ))}
            </div>
          </>
        )}
      </Panel>
      <Panel>
        <h2 className="text-sm font-medium">Recently analysed</h2>
        <p className="mb-3 text-xs text-muted">Stored in this browser. The label is the highest category from the last check on this device.</p>
        {recent.length === 0 ? <p className="text-sm text-muted">None yet.</p> : (
          <div className="space-y-2">
            {recent.map((item) => (
              <button key={item.mint} className="flex w-full items-center justify-between gap-3 border border-line px-3 py-2 text-left" onClick={() => openMint(item.mint)}>
                <span>
                  <span className="block text-sm">{maskOffensive(item.symbol) || shortMint(item.mint)}</span>
                  <span className="num text-xs text-muted">{formatUsd(item.priceUsd)} · {formatUsd(item.liquidityUsd)} · {formatUsd(item.volume24hUsd)}</span>
                </span>
                <span className="text-right text-xs">
                  <span className="block">{item.label}</span>
                  <span className="text-muted">{formatWhen(item.checkedAt)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function SortHead({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <th className="pb-2 font-normal">
      <button className={active ? "text-accent" : ""} onClick={onClick}>{label}</button>
    </th>
  );
}

function RowList({ rows, onOpen }: { rows: MarketRow[]; onOpen: (mint: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <button key={row.id} className="flex w-full items-center justify-between gap-3 border border-line px-3 py-2 text-left" onClick={() => onOpen(row.mint)}>
          <span>
            <span className="block text-sm">{maskOffensive(row.symbol) || "Unknown"} · {maskOffensive(row.name) || shortMint(row.mint)}</span>
            <span className="num text-xs text-muted">{formatUsd(row.priceUsd)} · Liquidity {formatUsd(row.liquidityUsd)} · 24h {formatUsd(row.volume24hUsd)}</span>
          </span>
          <CategoryText category={row.liquidityBand} />
        </button>
      ))}
    </div>
  );
}
