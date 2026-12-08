"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CATEGORY_LABEL, executionCategory, highestCategory } from "@/lib/calc/categories";
import { QUOTE_MULTIPLES } from "@/lib/calc/slippage";
import { acceptSettledQuote, acceptTokenResponse, bootMint, detailForPage } from "@/lib/page-token";
import { ladderFromRungs, pendingRungs, quoteKey, settleRung, type QuoteParams, type RungState } from "@/lib/quotes/rungs";
import type { QuoteLadder, TokenDetail } from "@/lib/types";

export const SELECTED_KEY = "exitlens.selectedMint";
export const RECENT_KEY = "exitlens.recent.v1";
const SIZE_KEY = "exitlens.sizeUsd";
const TOLERANCE_KEY = "exitlens.tolerance";
/** A token detail is reused for this long when you switch back to it. */
const DETAIL_TTL_MS = 60_000;
/** Settled quotes for one mint and size are shared by Risk, Exit Simulator and Planner for this long. */
const QUOTE_TTL_MS = 60_000;
const QUOTE_DEBOUNCE_MS = 300;
const MAX_QUOTE_ENTRIES = 40;
/** Single-size sell quotes (wallet bags, the comparison) run at most this many at a time. */
const SELL_CONCURRENCY = 2;
const SELL_PREFIX = "sell1|";

/** Store key for a 1x sell-only quote. It never collides with a full ladder for the same inputs. */
export function sellQuoteKey(params: QuoteParams): string {
  return SELL_PREFIX + quoteKey(params);
}

export type RecentToken = {
  mint: string;
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  label: string;
  checkedAt: string;
  /** CoinGecko token image, only when CoinGecko returned one. */
  imageUrl?: string | null;
};

type TokenContextValue = {
  /** The selected mint. */
  mint: string | null;
  /** Detail for the selected mint only. It is null while a different token is loading. */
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
  /** Settled rungs for the selected token and size. Null until the first rung settles. */
  ladder: QuoteLadder | null;
  /** Every rung for the selected token and size, pending ones included, smallest first. */
  rungs: RungState[];
  /** True while any rung is still pending. */
  loading: boolean;
  error: string | null;
  refresh: () => void;
  /** Mint the ladder and rungs were built for. Null until a token and a reference price are ready. */
  quotedMint: string | null;
  /** The 1x sell quote for any token and size, from the same store and quote route. */
  sellQuoteFor: (params: QuoteParams) => RungState | null;
  /** Requests a 1x sell quote unless a fresh one is already stored or in flight. */
  ensureSellQuote: (params: QuoteParams, force?: boolean) => void;
};

type QuoteEntry = {
  key: string;
  generation: number;
  createdAt: number;
  params: QuoteParams;
  rungs: RungState[];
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

/**
 * Token state for a page that takes ?mint=. It loads that mint and never returns another
 * token's detail: while the page mint and the loaded detail disagree, it reports loading.
 */
export function usePageToken(rawPageMint: string | null) {
  const pageMint = rawPageMint?.trim() || null;
  const token = useToken();
  const { load } = token;
  useEffect(() => {
    if (!pageMint) return;
    const timer = window.setTimeout(() => {
      void load(pageMint);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pageMint, load]);
  const wanted = pageMint ?? token.mint;
  const switching = Boolean(pageMint && token.mint !== pageMint);
  const detail = detailForPage(pageMint, token.mint, token.detail);
  return {
    detail,
    loading: token.loading || switching || Boolean(wanted && !detail && !token.error),
    error: switching ? null : token.error,
  };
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
  const [loaded, setLoaded] = useState<{ mint: string; detail: TokenDetail } | null>(null);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const detailCache = useRef(new Map<string, { at: number; detail: TokenDetail }>());
  const tokenSeq = useRef(0);
  const tokenAbort = useRef<AbortController | null>(null);

  const [sizeUsd, setSizeUsd] = useSessionNumber(SIZE_KEY, 1000);
  const [tolerancePercent, setTolerancePercent] = useSessionNumber(TOLERANCE_KEY, 1, true);
  const [referenceOverride, setReferenceOverrideState] = useState<{ mint: string; value: number } | null>(null);
  const [quoteStore, setQuoteStore] = useState<Record<string, QuoteEntry>>({});
  const quoteStoreRef = useRef<Record<string, QuoteEntry>>({});
  const [quoteNonce, setQuoteNonce] = useState(0);
  const lastNonce = useRef(0);
  const quoteGeneration = useRef(0);

  const load = useCallback(async (nextMint: string, force = false) => {
    const target = nextMint.trim();
    const cachedDetail = detailCache.current.get(target);
    if (!force && cachedDetail && cachedDetail.detail.mint === target && Date.now() - cachedDetail.at < DETAIL_TTL_MS) {
      // Cancel any request for another token so its late response cannot land.
      tokenSeq.current += 1;
      tokenAbort.current?.abort();
      setMint(target);
      setLoaded({ mint: target, detail: cachedDetail.detail });
      setTokenError(null);
      setTokenLoading(false);
      sessionStorage.setItem(SELECTED_KEY, target);
      return cachedDetail.detail;
    }
    const id = ++tokenSeq.current;
    tokenAbort.current?.abort();
    const controller = new AbortController();
    tokenAbort.current = controller;
    setMint(target);
    setLoaded((current) => (current?.mint === target ? current : null));
    setReferenceOverrideState(null);
    sessionStorage.setItem(SELECTED_KEY, target);
    setTokenLoading(true);
    setTokenError(null);
    try {
      const response = await fetch(`/api/tokens/${encodeURIComponent(target)}`, { signal: controller.signal });
      const body = (await response.json()) as TokenDetail & { error?: string };
      if (id !== tokenSeq.current) return null;
      if (!response.ok) throw new Error(body.error || "Token request failed.");
      if (!acceptTokenResponse(id, tokenSeq.current, target, body.mint)) {
        setLoaded(null);
        setTokenError("The token response did not match the requested mint.");
        return null;
      }
      detailCache.current.set(target, { at: Date.now(), detail: body });
      setLoaded({ mint: target, detail: body });
      return body;
    } catch (error) {
      if (id !== tokenSeq.current) return null;
      setLoaded(null);
      setTokenError(error instanceof Error ? error.message : "Token request failed.");
      return null;
    } finally {
      if (id === tokenSeq.current) setTokenLoading(false);
    }
  }, []);

  useEffect(() => {
    const urlMint = new URLSearchParams(window.location.search).get("mint");
    const saved = sessionStorage.getItem(SELECTED_KEY);
    const target = bootMint(urlMint, saved);
    if (!target) return;
    const timer = window.setTimeout(() => {
      void load(target);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const current = loaded && loaded.mint === mint ? loaded.detail : null;
  const activeOverride = current && referenceOverride?.mint === current.mint ? referenceOverride.value : null;
  const reference = current ? (activeOverride ?? current.referencePriceUsd) : null;
  const referenceReady = current?.decimals != null && reference != null && reference > 0 && sizeUsd > 0;
  const quoteParams = useMemo<QuoteParams | null>(() => {
    if (!referenceReady || !current || current.decimals == null || reference == null) return null;
    return {
      mint: current.mint,
      decimals: current.decimals,
      sizeUsd,
      referencePriceUsd: reference,
      slippageBps: Math.max(0, Math.min(10_000, Math.round(tolerancePercent * 100))),
      referenceKind: activeOverride != null ? "user_input" : "indicative_coingecko",
    };
  }, [referenceReady, current, reference, sizeUsd, tolerancePercent, activeOverride]);
  const currentKey = quoteParams ? quoteKey(quoteParams) : null;

  const quoteParamsRef = useRef<QuoteParams | null>(null);
  useEffect(() => {
    quoteStoreRef.current = quoteStore;
  }, [quoteStore]);
  useEffect(() => {
    quoteParamsRef.current = quoteParams;
  }, [quoteParams]);

  // One fetch per mint and size, shared by every page. Each rung is its own request, so rows
  // fill in as they arrive. Responses only ever update the entry they were requested for.
  // When the mint, size or tolerance changes, requests still in flight are aborted.
  useEffect(() => {
    const params = quoteParamsRef.current;
    if (!params || !currentKey || quoteKey(params) !== currentKey) return;
    const forced = quoteNonce !== lastNonce.current;
    lastNonce.current = quoteNonce;
    const existing = quoteStoreRef.current[currentKey];
    const fresh = existing && Date.now() - existing.createdAt < QUOTE_TTL_MS;
    const settled = existing?.rungs.every((rung) => rung.status === "done");
    if (!forced && fresh && settled) return;
    const key = currentKey;
    const controller = new AbortController();
    let generation = 0;
    const handle = window.setTimeout(() => {
      generation = ++quoteGeneration.current;
      const mine = generation;
      setQuoteStore((store) => {
        const entries = Object.values(store).sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_QUOTE_ENTRIES - 1);
        const next: Record<string, QuoteEntry> = {};
        for (const entry of entries) next[entry.key] = entry;
        next[key] = { key, generation: mine, createdAt: Date.now(), params, rungs: pendingRungs(params.sizeUsd) };
        return next;
      });
      const settle = (state: RungState, responseMint?: string | null, requireMint = false) =>
        setQuoteStore((store) => {
          const entry = store[key];
          if (
            !entry ||
            !acceptSettledQuote({
              aborted: controller.signal.aborted,
              requestGeneration: mine,
              entryGeneration: entry.generation,
              requestedMint: params.mint,
              responseMint,
              requireMint,
            })
          ) {
            return store;
          }
          return { ...store, [key]: { ...entry, rungs: settleRung(entry.rungs, state) } };
        });
      for (const multiple of QUOTE_MULTIPLES) {
        const rungSize = params.sizeUsd * multiple;
        void fetch("/api/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...params, multiple }),
          signal: controller.signal,
        })
          .then(async (response) => {
            const body = (await response.json()) as QuoteLadder & { error?: string };
            if (!response.ok) throw new Error(body.error || "Quote request failed.");
            const rung = body.rungs.find((item) => item.multiple === multiple);
            if (!rung) throw new Error("The quote response did not include this size.");
            settle({ status: "done", multiple, sizeUsd: rung.sizeUsd, rung, fetchedAt: body.fetchedAt, demo: body.demo, assumption: body.assumption }, body.mint, true);
          })
          .catch((error: unknown) => {
            settle({ status: "error", multiple, sizeUsd: rungSize, error: error instanceof Error ? error.message : "Quote request failed." });
          });
      }
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(handle);
      controller.abort();
      if (!generation) return;
      // An aborted entry would sit half pending, so drop it. Coming back to this size refetches.
      const aborted = generation;
      setQuoteStore((store) => {
        const entry = store[key];
        if (!entry || entry.generation !== aborted || entry.rungs.every((rung) => rung.status !== "pending")) return store;
        const next = { ...store };
        delete next[key];
        return next;
      });
    };
  }, [currentKey, quoteNonce]);

  // Sell-only quotes for other tokens share the store, the TTL and the /api/quotes route.
  // They are queued so a wallet with many bags does not burst the quote provider.
  const sellQueue = useRef<Array<{ key: string; params: QuoteParams }>>([]);
  const sellActive = useRef(0);
  const sellInFlight = useRef(new Set<string>());
  const pumpSell = useRef<() => void>(() => {});
  useEffect(() => {
    pumpSell.current = () => {
      while (sellActive.current < SELL_CONCURRENCY && sellQueue.current.length > 0) {
        const job = sellQueue.current.shift();
        if (!job) break;
        sellActive.current += 1;
        void fetch("/api/quotes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...job.params, multiple: 1 }),
        })
          .then(async (response): Promise<RungState> => {
            const body = (await response.json()) as QuoteLadder & { error?: string };
            if (!response.ok) throw new Error(body.error || "Quote request failed.");
            const rung = body.rungs.find((item) => item.multiple === 1);
            if (!rung) throw new Error("The quote response did not include this size.");
            return { status: "done", multiple: 1, sizeUsd: rung.sizeUsd, rung, fetchedAt: body.fetchedAt, demo: body.demo, assumption: body.assumption };
          })
          .catch((error: unknown): RungState => ({ status: "error", multiple: 1, sizeUsd: job.params.sizeUsd, error: error instanceof Error ? error.message : "Quote request failed." }))
          .then((state) => {
            setQuoteStore((store) => {
              const existing = store[job.key];
              if (!existing) return store;
              return { ...store, [job.key]: { ...existing, rungs: [state] } };
            });
          })
          .finally(() => {
            sellActive.current -= 1;
            sellInFlight.current.delete(job.key);
            pumpSell.current();
          });
      }
    };
  }, []);
  const ensureSellQuote = useCallback((params: QuoteParams, force = false) => {
    const key = sellQuoteKey(params);
    if (sellInFlight.current.has(key)) return;
    const existing = quoteStoreRef.current[key];
    const fresh = existing && Date.now() - existing.createdAt < QUOTE_TTL_MS && existing.rungs.every((rung) => rung.status !== "pending");
    if (fresh && !force) return;
    sellInFlight.current.add(key);
    const entry: QuoteEntry = { key, generation: 0, createdAt: Date.now(), params, rungs: [{ status: "pending", multiple: 1, sizeUsd: params.sizeUsd }] };
    quoteStoreRef.current = { ...quoteStoreRef.current, [key]: entry };
    setQuoteStore((store) => ({ ...store, [key]: entry }));
    sellQueue.current.push({ key, params });
    pumpSell.current();
  }, []);
  const sellQuoteFor = useCallback((params: QuoteParams) => quoteStore[sellQuoteKey(params)]?.rungs[0] ?? null, [quoteStore]);

  const entry = currentKey ? quoteStore[currentKey] : undefined;
  const rungs = useMemo(() => (quoteParams ? (entry?.rungs ?? pendingRungs(quoteParams.sizeUsd)) : []), [entry, quoteParams]);
  const ladder = useMemo(() => (quoteParams ? ladderFromRungs(quoteParams, rungs) : null), [quoteParams, rungs]);
  const quoteLoading = rungs.some((rung) => rung.status === "pending");
  const errors = useMemo(() => rungs.flatMap((rung) => (rung.status === "error" ? [rung.error] : [])), [rungs]);
  const allFailed = rungs.length > 0 && errors.length === rungs.length;

  useEffect(() => {
    if (!current || typeof window === "undefined") return;
    const rung = ladder?.rungs.find((item) => item.multiple === 1);
    const execution = executionCategory(
      tolerancePercent,
      rung?.sell?.slippageVsReferencePercent ?? null,
      rung?.sell?.adverseImpactPercent ?? null,
      Boolean(rung?.sell),
    );
    const overall = highestCategory([...current.dimensions.map((dimension) => dimension.category), execution]);
    const recent = readRecent();
    const next: RecentToken[] = [
      {
        mint: current.mint,
        symbol: current.symbol,
        name: current.name,
        priceUsd: current.referencePriceUsd,
        liquidityUsd: current.concentration.totalUsd,
        volume24hUsd: current.volume24hUsd,
        imageUrl: current.imageUrl ?? null,
        label: overall ? CATEGORY_LABEL[overall] : "Unavailable",
        checkedAt: new Date().toISOString(),
      },
      ...recent.filter((item) => item.mint !== current.mint),
    ].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("exitlens-recent"));
  }, [current, ladder, tolerancePercent]);

  const tokenValue = useMemo<TokenContextValue>(
    () => ({ mint, detail: current, loading: tokenLoading, error: tokenError, load }),
    [mint, current, tokenLoading, tokenError, load],
  );
  const quoteValue = useMemo<QuoteContextValue>(
    () => ({
      sizeUsd,
      setSizeUsd,
      tolerancePercent,
      setTolerancePercent,
      referenceOverride: activeOverride,
      setReferenceOverride: (value: number | null) => {
        if (value == null || !mint) {
          setReferenceOverrideState(null);
          return;
        }
        setReferenceOverrideState({ mint, value });
      },
      ladder,
      rungs,
      loading: quoteLoading,
      quotedMint: quoteParams?.mint ?? null,
      error: current && !referenceReady
        ? "A reference price and a position size are needed before quotes can run."
        : allFailed
          ? errors[0]
          : null,
      refresh: () => setQuoteNonce((value) => value + 1),
      sellQuoteFor,
      ensureSellQuote,
    }),
    [sizeUsd, setSizeUsd, tolerancePercent, setTolerancePercent, activeOverride, mint, ladder, rungs, quoteLoading, current, referenceReady, allFailed, errors, sellQuoteFor, ensureSellQuote, quoteParams],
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

/** The recently analysed tokens in this browser, kept in sync across views. */
export function useRecent() {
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

/** The 1x sell quote for a token and size from the shared store, requested when missing. */
export function useSellQuote(params: QuoteParams | null): { state: RungState | null; refresh: () => void } {
  const { sellQuoteFor, ensureSellQuote } = useQuotes();
  const state = params ? sellQuoteFor(params) : null;
  const key = params ? sellQuoteKey(params) : null;
  const missing = state == null;
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  });
  useEffect(() => {
    if (!key || !missing || !paramsRef.current) return;
    ensureSellQuote(paramsRef.current);
  }, [key, missing, ensureSellQuote]);
  const refresh = useCallback(() => {
    if (paramsRef.current) ensureSellQuote(paramsRef.current, true);
  }, [ensureSellQuote]);
  return { state, refresh };
}
