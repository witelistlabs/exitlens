"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CATEGORY_LABEL, executionCategory, highestCategory } from "@/lib/calc/categories";
import type { QuoteLadder, TokenDetail } from "@/lib/types";

export const SELECTED_KEY = "exitlens.selectedMint";
export const RECENT_KEY = "exitlens.recent.v1";
const SIZE_KEY = "exitlens.sizeUsd";
const TOLERANCE_KEY = "exitlens.tolerance";

export type RecentToken = {
  mint: string;
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  label: string;
  checkedAt: string;
};

type TokenContextValue = {
  mint: string | null;
  detail: TokenDetail | null;
  loading: boolean;
  error: string | null;
  load: (mint: string, force?: boolean) => Promise<TokenDetail | null>;
};

type QuoteContextValue = {
  sizeUsd: number;
  setSizeUsd: (value: number) => void;
  tolerancePercent: number;
  setTolerancePercent: (value: number) => void;
  referenceOverride: number | null;
  setReferenceOverride: (value: number | null) => void;
  ladder: QuoteLadder | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

const TokenContext = createContext<TokenContextValue | null>(null);
const QuoteContext = createContext<QuoteContextValue | null>(null);

export function useToken() {
  const value = useContext(TokenContext);
  if (!value) throw new Error("Token context is missing.");
  return value;
}

export function useQuotes() {
  const value = useContext(QuoteContext);
  if (!value) throw new Error("Quote context is missing.");
  return value;
}

function useSessionNumber(key: string, fallback: number, allowZero = false) {
  const raw = useSyncExternalStore(
    (onStoreChange) => {
      const handler = () => onStoreChange();
      window.addEventListener(key, handler);
      return () => window.removeEventListener(key, handler);
    },
    () => sessionStorage.getItem(key) ?? "",
    () => "",
  );
  const parsed = raw === "" ? fallback : Number(raw);
  const valid = Number.isFinite(parsed) && (allowZero ? parsed >= 0 : parsed > 0);
  const value = valid ? parsed : fallback;
  const setValue = useCallback(
    (next: number) => {
      const nextValid = Number.isFinite(next) && (allowZero ? next >= 0 : next > 0);
      if (!nextValid) return;
      sessionStorage.setItem(key, String(next));
      window.dispatchEvent(new Event(key));
    },
    [allowZero, key],
  );
  return [value, setValue] as const;
}

export function MarketState({ children }: { children: React.ReactNode }) {
  const [mint, setMint] = useState<string | null>(null);
  const [detail, setDetail] = useState<TokenDetail | null>(null);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const detailRef = useRef<TokenDetail | null>(null);
  const tokenSeq = useRef(0);

  const [sizeUsd, setSizeUsd] = useSessionNumber(SIZE_KEY, 1000);
  const [tolerancePercent, setTolerancePercent] = useSessionNumber(TOLERANCE_KEY, 1, true);
  const [referenceOverride, setReferenceOverride] = useState<number | null>(null);
  const [ladder, setLadder] = useState<QuoteLadder | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const quoteSeq = useRef(0);

  const load = useCallback(async (nextMint: string, force = false) => {
    if (!force && detailRef.current?.mint === nextMint) {
      setMint(nextMint);
      sessionStorage.setItem(SELECTED_KEY, nextMint);
      return detailRef.current;
    }
    const id = ++tokenSeq.current;
    setMint(nextMint);
    sessionStorage.setItem(SELECTED_KEY, nextMint);
    setTokenLoading(true);
    setTokenError(null);
    try {
      const response = await fetch(`/api/tokens/${encodeURIComponent(nextMint)}`);
      const body = (await response.json()) as TokenDetail & { error?: string };
      if (id !== tokenSeq.current) return null;
      if (!response.ok) throw new Error(body.error || "Token request failed.");
      detailRef.current = body;
      setDetail(body);
      setReferenceOverride(null);
      return body;
    } catch (error) {
      if (id !== tokenSeq.current) return null;
      detailRef.current = null;
      setDetail(null);
      setTokenError(error instanceof Error ? error.message : "Token request failed.");
      return null;
    } finally {
      if (id === tokenSeq.current) setTokenLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(SELECTED_KEY);
    if (!saved) return;
    const timer = window.setTimeout(() => {
      void load(saved);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!detail || detail.decimals == null) return;
    const reference = referenceOverride ?? detail.referencePriceUsd;
    if (reference == null || !(reference > 0) || !(sizeUsd > 0)) return;
    const handle = window.setTimeout(() => {
      const id = ++quoteSeq.current;
      setQuoteLoading(true);
      void fetch("/api/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mint: detail.mint,
          decimals: detail.decimals,
          sizeUsd,
          referencePriceUsd: reference,
          slippageBps: Math.max(0, Math.min(10_000, Math.round(tolerancePercent * 100))),
          referenceKind: referenceOverride != null ? "user_input" : "indicative_coingecko",
        }),
      })
        .then(async (response) => {
          const body = (await response.json()) as QuoteLadder & { error?: string };
          if (id !== quoteSeq.current) return;
          if (!response.ok) throw new Error(body.error || "Quote request failed.");
          setLadder(body);
          setQuoteError(null);
        })
        .catch((error: unknown) => {
          if (id !== quoteSeq.current) return;
          setQuoteError(error instanceof Error ? error.message : "Quote request failed.");
        })
        .finally(() => {
          if (id === quoteSeq.current) setQuoteLoading(false);
        });
    }, 450);
    return () => window.clearTimeout(handle);
  }, [detail, sizeUsd, tolerancePercent, referenceOverride, quoteNonce]);

  useEffect(() => {
    if (!detail || typeof window === "undefined") return;
    const rung = ladder?.mint === detail.mint ? ladder.rungs.find((item) => item.multiple === 1) : undefined;
    const execution = executionCategory(
      tolerancePercent,
      rung?.sell?.slippageVsReferencePercent ?? null,
      rung?.sell?.adverseImpactPercent ?? null,
      Boolean(rung?.sell),
    );
    const overall = highestCategory([...detail.dimensions.map((dimension) => dimension.category), execution]);
    const recent = readRecent();
    const next: RecentToken[] = [
      {
        mint: detail.mint,
        symbol: detail.symbol,
        name: detail.name,
        priceUsd: detail.referencePriceUsd,
        liquidityUsd: detail.concentration.totalUsd,
        volume24hUsd: detail.volume24hUsd,
        label: overall ? CATEGORY_LABEL[overall] : "Unavailable",
        checkedAt: new Date().toISOString(),
      },
      ...recent.filter((item) => item.mint !== detail.mint),
    ].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("exitlens-recent"));
  }, [detail, ladder, tolerancePercent]);

  const tokenValue = useMemo<TokenContextValue>(
    () => ({ mint, detail, loading: tokenLoading, error: tokenError, load }),
    [mint, detail, tokenLoading, tokenError, load],
  );
  const referenceReady = detail?.decimals != null && (referenceOverride ?? detail.referencePriceUsd) != null && sizeUsd > 0;
  const quoteValue = useMemo<QuoteContextValue>(
    () => ({
      sizeUsd,
      setSizeUsd,
      tolerancePercent,
      setTolerancePercent,
      referenceOverride,
      setReferenceOverride,
      ladder: detail && ladder?.mint === detail.mint ? ladder : null,
      loading: quoteLoading,
      error: referenceReady ? quoteError : detail ? "A reference price and a position size are needed before quotes can run." : quoteError,
      refresh: () => setQuoteNonce((value) => value + 1),
    }),
    [sizeUsd, setSizeUsd, tolerancePercent, setTolerancePercent, referenceOverride, ladder, quoteLoading, quoteError, detail, referenceReady],
  );

  return (
    <TokenContext.Provider value={tokenValue}>
      <QuoteContext.Provider value={quoteValue}>{children}</QuoteContext.Provider>
    </TokenContext.Provider>
  );
}

export function readRecent(): RecentToken[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as RecentToken[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
