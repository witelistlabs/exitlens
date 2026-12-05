"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Category } from "@/lib/calc/categories";
import { formatDays, formatUsd, formatUsdCompact, formatWhen, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { buttonClass, CategoryPill, inputClass, PageHeader, Panel, PanelHead, Skeleton, Timestamp, TokenAvatar } from "@/components/ui";
import { RECENT_KEY, useToken, type RecentToken } from "@/components/state";
import type { MarketRow } from "@/lib/types";

type SortKey = "asset" | "price" | "liquidity" | "volume" | "age" | "band";

const BAND_RANK: Record<Category, number> = { low: 0, moderate: 1, elevated: 2, high: 3 };

function sortRows(rows: MarketRow[], key: SortKey, direction: 1 | -1) {
  return [...rows].sort((a, b) => {
    const value = (row: MarketRow) => {
      if (key === "asset") return (row.symbol || row.name || "").toLowerCase();
      if (key === "price") return row.priceUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "liquidity") return row.liquidityUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "volume") return row.volume24hUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "age") return row.ageDays ?? Number.NEGATIVE_INFINITY;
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

  const listLabel = trendingDemo ? "Recorded sample pools" : "Trending Solana pools";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Discover"
        title="Check the exit before the entry"
        description="Search a Solana token by name, symbol or mint address, then check how much of a position the pools can take back. The check informs you. It does not tell you to trade."
      />
      <form onSubmit={onSearch} className="rounded-lg border border-line bg-panel p-2" role="search">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Token name, symbol or mint</span>
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M13.2 13.2 17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input className={`${inputClass} border-transparent bg-bg pl-10`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="SAMPLE, symbol, or mint" autoCapitalize="off" autoCorrect="off" />
          </label>
          <button className={`${buttonClass} sm:w-32`} type="submit">
            Search
          </button>
        </div>
      </form>
      {searching ? <Skeleton className="h-16" /> : null}
      {searchError ? <p className="text-sm text-danger">{searchError}</p> : null}
      {hits.length > 0 || searchMessage ? (
        <Panel flush>
          <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
            <h2 className="text-[15px] font-medium">Search results</h2>
            <Timestamp at={searchAt} />
          </div>
          {searchMessage ? <p className="px-4 pt-2 text-sm text-muted sm:px-5">{searchMessage}</p> : null}
          <MarketTable rows={hits} onOpen={openMint} />
        </Panel>
      ) : null}
      <Panel flush>
        <div className="flex flex-wrap items-end justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-medium">
              {listLabel}
              {!trendingLoading ? <span className="num rounded border border-line px-1.5 py-0.5 text-[11px] font-normal text-muted">{rows.length}</span> : null}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {trendingDemo
                ? "Recorded sample list. The liquidity band uses the liquidity figure in the row."
                : "CoinGecko on-chain trending list, 24h. The liquidity band uses the liquidity figure in the row."}
            </p>
          </div>
          <Timestamp at={trendingAt} prefix="Fetched" />
        </div>
        {trendingMessage ? <p className="px-4 pt-3 text-sm text-muted sm:px-5">{trendingMessage}</p> : null}
        {trendingError ? <p className="px-4 pt-3 text-sm text-danger sm:px-5">{trendingError}</p> : null}
        {trendingLoading ? (
          <div className="space-y-2 p-4 sm:p-5" aria-busy="true" aria-label="Loading trending pools">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : (
          <MarketTable rows={trending} onOpen={openMint} sort={{ key: sortKey, direction, toggle }} />
        )}
      </Panel>
      <Panel>
        <PanelHead title="Recently analysed">
          <p className="mt-1 text-xs text-muted">Stored in this browser. The label is the highest category from the last check on this device.</p>
        </PanelHead>
        {recent.length === 0 ? <p className="text-sm text-muted">None yet. Checked tokens appear here.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((item) => (
              <button key={item.mint} className="flex w-full items-center gap-3 rounded-md border border-line bg-bg-2 px-3 py-2.5 text-left transition-colors hover:border-[#323b46] hover:bg-elevated" onClick={() => openMint(item.mint)}>
                <TokenAvatar symbol={maskOffensive(item.symbol)} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{maskOffensive(item.symbol) || shortMint(item.mint)}</span>
                    <span className="text-xs text-ink">{item.label}</span>
                  </span>
                  <span className="num mt-0.5 block truncate text-xs text-muted">{formatUsd(item.priceUsd)} · Liq. {formatUsdCompact(item.liquidityUsd)} · {formatWhen(item.checkedAt)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

type SortProps = { key: SortKey; direction: 1 | -1; toggle: (key: SortKey) => void };

function SortHead({ label, column, sort, align = "right" }: { label: string; column: SortKey; sort?: SortProps; align?: "left" | "right" }) {
  const active = sort?.key === column;
  const ariaSort = active ? (sort?.direction === 1 ? "ascending" : "descending") : "none";
  return (
    <th className={`px-3 py-2.5 font-medium ${align === "right" ? "text-right" : "text-left"}`} aria-sort={sort ? ariaSort : undefined} scope="col">
      {sort ? (
        <button className={`inline-flex items-center gap-1 uppercase tracking-[0.08em] ${active ? "text-ink" : "hover:text-ink"}`} onClick={() => sort.toggle(column)}>
          {label}
          <span className={`text-[9px] ${active ? "text-accent" : "text-line"}`} aria-hidden="true">{active && sort.direction === 1 ? "▲" : "▼"}</span>
        </button>
      ) : (
        <span className="uppercase tracking-[0.08em]">{label}</span>
      )}
    </th>
  );
}

function MarketTable({ rows, onOpen, sort }: { rows: MarketRow[]; onOpen: (mint: string) => void; sort?: SortProps }) {
  if (rows.length === 0) return <div className="h-4" />;
  return (
    <>
      <div className="mt-4 hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-y border-line bg-bg-2 text-[11px] text-muted">
            <tr>
              <th className="w-10 py-2.5 pl-5 pr-1 text-right font-medium" scope="col">#</th>
              <SortHead label="Asset" column="asset" sort={sort} align="left" />
              <SortHead label="Price" column="price" sort={sort} />
              <SortHead label="Liquidity" column="liquidity" sort={sort} />
              <SortHead label="24h volume" column="volume" sort={sort} />
              <SortHead label="Pool age" column="age" sort={sort} />
              <SortHead label="Liquidity band" column="band" sort={sort} align="left" />
              <th className="py-2.5 pl-3 pr-5 text-right font-medium" scope="col"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} className="group border-b border-line/70 transition-colors last:border-b-0 hover:bg-elevated/60">
                <td className="num py-3 pl-5 pr-1 text-right text-xs text-muted">{index + 1}</td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-3">
                    <TokenAvatar symbol={maskOffensive(row.symbol)} size={30} />
                    <div className="min-w-0">
                      <p className="flex items-baseline gap-2">
                        <span className="font-semibold text-ink">{maskOffensive(row.symbol) || "Unknown"}</span>
                        <span className="truncate text-xs text-muted">{maskOffensive(row.name) || shortMint(row.mint)}</span>
                      </p>
                      <p className="truncate text-xs text-muted">{row.dex || "DEX unavailable"}{row.poolName ? ` · ${maskOffensive(row.poolName)}` : ""}</p>
                    </div>
                  </div>
                </td>
                <td className="num px-3 py-3 text-right">{formatUsd(row.priceUsd)}</td>
                <td className="num px-3 py-3 text-right">{formatUsdCompact(row.liquidityUsd)}</td>
                <td className="num px-3 py-3 text-right">{formatUsdCompact(row.volume24hUsd)}</td>
                <td className="num px-3 py-3 text-right text-muted">{formatDays(row.ageDays)}</td>
                <td className="px-3 py-3"><CategoryPill category={row.liquidityBand} /></td>
                <td className="py-3 pl-3 pr-5 text-right">
                  <button className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-bg" onClick={() => onOpen(row.mint)}>
                    Check exit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 p-3 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <button className="block w-full rounded-md border border-line bg-bg-2 p-3 text-left transition-colors active:bg-elevated" onClick={() => onOpen(row.mint)}>
              <span className="flex items-center gap-3">
                <TokenAvatar symbol={maskOffensive(row.symbol)} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{maskOffensive(row.symbol) || "Unknown"}</span>
                    <span className="num text-sm">{formatUsd(row.priceUsd)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted">{row.dex || "DEX unavailable"}{row.poolName ? ` · ${maskOffensive(row.poolName)}` : ""}</span>
                </span>
              </span>
              <span className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <span><span className="block text-muted">Liquidity</span><span className="num text-ink">{formatUsdCompact(row.liquidityUsd)}</span></span>
                <span><span className="block text-muted">24h volume</span><span className="num text-ink">{formatUsdCompact(row.volume24hUsd)}</span></span>
                <span><span className="block text-muted">Pool age</span><span className="num text-ink">{formatDays(row.ageDays)}</span></span>
              </span>
              <span className="mt-3 flex items-center justify-between gap-2">
                <CategoryPill category={row.liquidityBand} />
                <span className="text-xs font-semibold text-accent">Check exit</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
