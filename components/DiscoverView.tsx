"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Category } from "@/lib/calc/categories";
import { formatNumber, formatUsd, formatUsdShort, formatWhen, shortMint } from "@/lib/format";
import { maskOffensive } from "@/lib/moderation";
import { buttonClass, CategoryPill, inputClass, Panel, PanelHead, Skeleton, Timestamp, TokenAvatar } from "@/components/ui";
import { RECENT_KEY, useToken, type RecentToken } from "@/components/state";
import type { MarketRow } from "@/lib/types";

type SortKey = "asset" | "price" | "change" | "liquidity" | "volume" | "mcap" | "fdv" | "age" | "band";

const BAND_RANK: Record<Category, number> = { low: 0, moderate: 1, elevated: 2, high: 3 };

function sortRows(rows: MarketRow[], key: SortKey, direction: 1 | -1) {
  return [...rows].sort((a, b) => {
    const value = (row: MarketRow) => {
      if (key === "asset") return (row.symbol || row.name || "").toLowerCase();
      if (key === "price") return row.priceUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "liquidity") return row.liquidityUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "volume") return row.volume24hUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "age") return row.ageDays ?? Number.NEGATIVE_INFINITY;
      if (key === "change") return row.priceChange24hPercent ?? Number.NEGATIVE_INFINITY;
      if (key === "mcap") return row.marketCapUsd ?? Number.NEGATIVE_INFINITY;
      if (key === "fdv") return row.fdvUsd ?? Number.NEGATIVE_INFINITY;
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
    <div className="space-y-4">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.01em]">Discover</h1>
          <p className="mt-0.5 text-[13px] text-muted">Find a Solana token, then check its exit. Information only, not advice to trade.</p>
        </div>
        <form onSubmit={onSearch} className="flex gap-2 lg:w-[460px]" role="search">
          <label className="relative flex-1">
            <span className="sr-only">Name, symbol or mint</span>
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M13.2 13.2 17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input className={`${inputClass} py-2 pl-9 text-sm`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, symbol or mint" autoCapitalize="off" autoCorrect="off" />
          </label>
          <button className={`${buttonClass} px-4 py-2`} type="submit">
            Search
          </button>
        </form>
      </header>
      {searching ? <Skeleton className="h-16" /> : null}
      {searchError ? <p className="text-sm text-danger">{searchError}</p> : null}
      {hits.length > 0 || searchMessage ? (
        <Panel flush>
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
            <h2 className="text-sm font-medium">Search results</h2>
            <Timestamp at={searchAt} />
          </div>
          {searchMessage ? <p className="px-3 pb-2 text-sm text-muted sm:px-4">{searchMessage}</p> : null}
          <MarketTable rows={hits} onOpen={openMint} />
        </Panel>
      ) : null}
      <Panel flush>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 sm:px-4">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            {listLabel}
            {!trendingLoading ? <span className="num rounded border border-line px-1.5 text-[11px] font-normal text-muted">{rows.length}</span> : null}
            <span className="hidden text-xs font-normal text-muted sm:inline">{trendingDemo ? "Recorded sample list" : "CoinGecko on-chain, 24h"}</span>
          </h2>
          <Timestamp at={trendingAt} prefix="Fetched" />
        </div>
        {trendingMessage ? <p className="px-3 pb-2 text-xs text-muted sm:px-4">{trendingMessage}</p> : null}
        {trendingError ? <p className="px-3 pb-2 text-sm text-danger sm:px-4">{trendingError}</p> : null}
        {trendingLoading ? (
          <div className="space-y-1.5 p-3" aria-busy="true" aria-label="Loading trending pools">
            {[0, 1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-10" />)}
          </div>
        ) : (
          <MarketTable rows={trending} onOpen={openMint} sort={{ key: sortKey, direction, toggle }} />
        )}
        <p className="border-t border-line px-3 py-2 text-[11px] text-muted sm:px-4">The liquidity band uses the liquidity figure in the row.{trending.some((row) => row.priceChange24hPercent != null) ? " Change is the CoinGecko 24h price change, as returned." : ""}</p>
      </Panel>
      <Panel>
        <PanelHead title="Recently analysed">
          <p className="mt-1 text-xs text-muted">Stored in this browser. The label is the highest category from the last check on this device.</p>
        </PanelHead>
        {recent.length === 0 ? <p className="text-sm text-muted">None yet. Checked tokens appear here.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((item) => (
              <button key={item.mint} className="flex w-full items-center gap-3 rounded-md border border-line bg-bg-2 px-3 py-2 text-left transition-colors hover:border-[#323b46] hover:bg-elevated" onClick={() => openMint(item.mint)}>
                <TokenAvatar symbol={maskOffensive(item.symbol)} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{maskOffensive(item.symbol) || shortMint(item.mint)}</span>
                    <span className="text-xs text-ink">{item.label}</span>
                  </span>
                  <span className="num mt-0.5 block truncate text-xs text-muted">{formatUsd(item.priceUsd)} · Liq. {formatUsdShort(item.liquidityUsd)} · {formatWhen(item.checkedAt)}</span>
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

function SortHead({ label, column, sort, align = "right", className = "" }: { label: string; column: SortKey; sort?: SortProps; align?: "left" | "right"; className?: string }) {
  const active = sort?.key === column;
  const ariaSort = active ? (sort?.direction === 1 ? "ascending" : "descending") : "none";
  return (
    <th className={`whitespace-nowrap px-2 py-2 font-medium ${align === "right" ? "text-right" : "text-left"} ${className}`} aria-sort={sort ? ariaSort : undefined} scope="col">
      {sort ? (
        <button className={`inline-flex items-center gap-1 ${active ? "text-ink" : "hover:text-ink"}`} onClick={() => sort.toggle(column)}>
          {label}
          <span className={`text-[8px] ${active ? "text-accent" : "text-line"}`} aria-hidden="true">{active && sort.direction === 1 ? "▲" : "▼"}</span>
        </button>
      ) : (
        <span>{label}</span>
      )}
    </th>
  );
}

/** 24h change as returned. Down is red with a down glyph, up stays Cloud with an up glyph. */
function Change({ value, className = "" }: { value: number | null | undefined; className?: string }) {
  if (value == null || !Number.isFinite(value)) return <span className={`text-muted ${className}`}>n/a</span>;
  const down = value < 0;
  const flat = value === 0;
  const text = `${value > 0 ? "+" : ""}${formatNumber(value, Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2)}%`;
  return (
    <span className={`num whitespace-nowrap ${down ? "text-danger" : flat ? "text-muted" : "text-ink"} ${className}`}>
      <span className="sr-only">{down ? "Down " : flat ? "Unchanged " : "Up "}</span>
      <span aria-hidden="true" className="mr-0.5 text-[9px]">{down ? "▼" : flat ? "" : "▲"}</span>
      {text}
    </span>
  );
}

function ageText(days: number | null) {
  if (days == null || !Number.isFinite(days)) return "n/a";
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`;
  if (days < 60) return `${Math.round(days)}d`;
  if (days < 730) return `${Math.round(days / 30.44)}mo`;
  return `${formatNumber(days / 365.25, 1)}y`;
}

function MarketTable({ rows, onOpen, sort }: { rows: MarketRow[]; onOpen: (mint: string) => void; sort?: SortProps }) {
  if (rows.length === 0) return <div className="h-2" />;
  const hasChange = rows.some((row) => row.priceChange24hPercent != null);
  const hasMcap = rows.some((row) => row.marketCapUsd != null);
  const hasFdv = rows.some((row) => row.fdvUsd != null);
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-[13px]">
          <thead className="border-y border-line bg-bg-2 text-[11px] text-muted">
            <tr>
              <th className="w-8 py-2 pl-4 pr-1 text-right font-medium" scope="col">#</th>
              <SortHead label="Token" column="asset" sort={sort} align="left" />
              <SortHead label="Price" column="price" sort={sort} />
              {hasChange ? <SortHead label="24h" column="change" sort={sort} /> : null}
              <SortHead label="Liquidity" column="liquidity" sort={sort} />
              <SortHead label="Volume 24h" column="volume" sort={sort} />
              {hasMcap ? <SortHead label="Mkt cap" column="mcap" sort={sort} /> : null}
              {hasFdv ? <SortHead label="FDV" column="fdv" sort={sort} className="hidden xl:table-cell" /> : null}
              <SortHead label="Age" column="age" sort={sort} />
              <SortHead label="Liquidity band" column="band" sort={sort} align="left" />
              <th className="py-2 pl-2 pr-4 text-right font-medium" scope="col"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const symbol = maskOffensive(row.symbol) || "Unknown";
              const name = maskOffensive(row.name) || shortMint(row.mint);
              return (
                <tr key={row.id} className="border-b border-line/60 transition-colors last:border-b-0 hover:bg-elevated/50">
                  <td className="num py-1.5 pl-4 pr-1 text-right text-[11px] text-muted">{index + 1}</td>
                  <td className="max-w-[260px] px-2 py-1.5">
                    <div className="flex items-center gap-2.5">
                      <TokenAvatar symbol={symbol} imageUrl={row.imageUrl} size={28} />
                      <div className="min-w-0">
                        <p className="flex min-w-0 items-baseline gap-1.5" title={`${symbol} · ${name}`}>
                          <span className="shrink-0 font-semibold text-ink">{symbol}</span>
                          {name !== symbol ? <span className="truncate text-xs text-muted">{name}</span> : null}
                        </p>
                        <p className="truncate text-[11px] text-muted">{row.dex || "DEX unavailable"}{row.poolName ? ` · ${maskOffensive(row.poolName)}` : ""}</p>
                      </div>
                    </div>
                  </td>
                  <td className="num whitespace-nowrap px-2 py-1.5 text-right">{formatUsd(row.priceUsd)}</td>
                  {hasChange ? <td className="px-2 py-1.5 text-right"><Change value={row.priceChange24hPercent} /></td> : null}
                  <td className="num px-2 py-1.5 text-right">{formatUsdShort(row.liquidityUsd)}</td>
                  <td className="num px-2 py-1.5 text-right">{formatUsdShort(row.volume24hUsd)}</td>
                  {hasMcap ? <td className="num px-2 py-1.5 text-right">{row.marketCapUsd == null ? <span className="text-muted">n/a</span> : formatUsdShort(row.marketCapUsd)}</td> : null}
                  {hasFdv ? <td className="num hidden px-2 py-1.5 text-right xl:table-cell">{row.fdvUsd == null ? <span className="text-muted">n/a</span> : formatUsdShort(row.fdvUsd)}</td> : null}
                  <td className="num px-2 py-1.5 text-right text-muted">{ageText(row.ageDays)}</td>
                  <td className="px-2 py-1.5"><CategoryPill category={row.liquidityBand} compact /></td>
                  <td className="py-1.5 pl-2 pr-4 text-right">
                    <button className="whitespace-nowrap rounded-md border border-accent/40 px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-bg" onClick={() => onOpen(row.mint)}>
                      Check exit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line/70 border-t border-line md:hidden">
        {rows.map((row) => {
          const symbol = maskOffensive(row.symbol) || "Unknown";
          const name = maskOffensive(row.name) || shortMint(row.mint);
          return (
            <li key={row.id}>
              <button className="block w-full px-3 py-2.5 text-left transition-colors active:bg-elevated" onClick={() => onOpen(row.mint)}>
                <span className="flex items-center gap-2.5">
                  <TokenAvatar symbol={symbol} imageUrl={row.imageUrl} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="flex min-w-0 items-baseline gap-1.5">
                        <span className="shrink-0 text-sm font-semibold">{symbol}</span>
                        {name !== symbol ? <span className="truncate text-xs text-muted">{name}</span> : null}
                      </span>
                      <span className="num shrink-0 text-[13px]">{formatUsd(row.priceUsd)}</span>
                    </span>
                    <span className="mt-0.5 flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="num truncate text-muted">Liq {formatUsdShort(row.liquidityUsd)} · Vol {formatUsdShort(row.volume24hUsd)} · {ageText(row.ageDays)}</span>
                      {row.priceChange24hPercent != null ? <Change value={row.priceChange24hPercent} className="shrink-0" /> : null}
                    </span>
                  </span>
                </span>
                <span className="mt-1.5 flex items-center justify-between gap-2 pl-[40px]">
                  <CategoryPill category={row.liquidityBand} compact />
                  <span className="rounded-md border border-accent/40 px-2 py-0.5 text-[11px] font-semibold text-accent">Check exit</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
