"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { highestCategory } from "@/lib/calc/categories";
import { exitLiquidityLimit } from "@/lib/calc/exit-cap";
import { pastTolerance } from "@/lib/calc/tolerance";
import { settledExitRungs } from "@/lib/quotes/rungs";
import { buildExecutionDimension } from "@/lib/calc/dimensions";
import { sizePosition } from "@/lib/calc/sizing";
import { formatPct, formatPrecise, formatUsd } from "@/lib/format";
import type { JournalEntry } from "@/lib/journal";
import { usePageToken, useQuotes, useToken } from "@/components/state";
import { Eyebrow, Field, inputClass, Kind, Panel, Skeleton, Timestamp } from "@/components/ui";

const JOURNAL_KEY = "exitlens.journal.v1";
const PLAN_KEY = "exitlens.plan.v1";

type PlanDraft = {
  /** The token the entry, stop and cost fields were typed for. */
  mint?: string | null;
  equityUsd: string;
  riskPercent: string;
  entryPriceUsd: string;
  stopPriceUsd: string;
  executionCostPercent: string;
};

const EMPTY: PlanDraft = {
  equityUsd: "10000",
  riskPercent: "1",
  entryPriceUsd: "",
  stopPriceUsd: "",
  executionCostPercent: "",
};

function usePlanDraft(): [PlanDraft, (next: PlanDraft) => void] {
  const raw = useSyncExternalStore(
    (onStoreChange) => {
      const handler = () => onStoreChange();
      window.addEventListener("exitlens-plan", handler);
      return () => window.removeEventListener("exitlens-plan", handler);
    },
    () => sessionStorage.getItem(PLAN_KEY) || "",
    () => "",
  );
  const draft = useMemo(() => {
    if (!raw) return EMPTY;
    try {
      return { ...EMPTY, ...(JSON.parse(raw) as Partial<PlanDraft>) };
    } catch {
      return EMPTY;
    }
  }, [raw]);
  return [
    draft,
    (next: PlanDraft) => {
      sessionStorage.setItem(PLAN_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("exitlens-plan"));
    },
  ];
}

export function PlanView() {
  const router = useRouter();
  const params = useSearchParams();
  const mint = params.get("mint");
  const { mint: selectedMint } = useToken();
  const { detail, loading: tokenLoading } = usePageToken(mint);
  const { sizeUsd, tolerancePercent, ladder, rungs, error: quoteError } = useQuotes();
  const [storedDraft, setDraft] = usePlanDraft();
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const activeMint = detail?.mint ?? mint ?? selectedMint ?? null;
  // Entry, stop and cost belong to one token. Switching token starts them again from its own data.
  const draft = useMemo<PlanDraft>(
    () =>
      storedDraft.mint && activeMint && storedDraft.mint !== activeMint
        ? { ...storedDraft, mint: activeMint, entryPriceUsd: "", stopPriceUsd: "", executionCostPercent: "" }
        : storedDraft,
    [storedDraft, activeMint],
  );

  const impact = ladder?.rungs.find((rung) => rung.multiple === 1)?.sell?.adverseImpactPercent ?? null;
  const entryValue = draft.entryPriceUsd || (detail?.referencePriceUsd != null ? String(detail.referencePriceUsd) : "");
  const costValue =
    draft.executionCostPercent || (impact == null ? "" : String(Number(impact.toPrecision(3))));

  const exitRungs = useMemo(
    () => settledExitRungs(rungs, (rung) => pastTolerance(rung.slippagePercent, rung.adverseImpactPercent, tolerancePercent)),
    [rungs, tolerancePercent],
  );
  const exitLimitPending = Boolean(detail) && rungs.length > 0 && exitRungs == null && !quoteError;
  const exitLimit = useMemo(() => (exitRungs ? exitLiquidityLimit(exitRungs, tolerancePercent).limitUsd : null), [exitRungs, tolerancePercent]);

  const result = sizePosition({
    equityUsd: Number(draft.equityUsd),
    riskPercent: Number(draft.riskPercent),
    entryPriceUsd: Number(entryValue),
    stopPriceUsd: Number(draft.stopPriceUsd),
    slippageTolerancePercent: tolerancePercent,
    executionCostPercent: Number(costValue),
    exitLimitUsd: exitLimit,
    exitLimitPending,
  });

  function update(key: keyof PlanDraft, value: string) {
    setDraft({ ...draft, mint: activeMint, [key]: value });
    setSavedNote(null);
  }

  function save() {
    if (!detail) return;
    const rung = ladder?.rungs.find((item) => item.multiple === 1);
    const execution = buildExecutionDimension({
      tolerancePercent,
      slippagePercent: rung?.sell?.slippageVsReferencePercent ?? null,
      adverseImpactPercent: rung?.sell?.adverseImpactPercent ?? null,
      quoteAvailable: Boolean(rung?.sell),
      sizeUsd,
      quotedAt: rung?.sell?.fetchedAt ?? null,
      sample: Boolean(ladder?.demo),
    });
    const dimensions = [...detail.dimensions, execution].map((dimension) => ({
      id: dimension.id,
      title: dimension.title,
      category: dimension.category,
      supporting: dimension.supporting,
    }));
    const entry: JournalEntry = {
      id: crypto.randomUUID(),
      savedAt: new Date().toISOString(),
      demo: detail.demo || Boolean(ladder?.demo),
      token: { mint: detail.mint, symbol: detail.symbol, name: detail.name, decimals: detail.decimals },
      inputs: {
        sizeUsd,
        equityUsd: Number(draft.equityUsd),
        riskPercent: Number(draft.riskPercent),
        entryPriceUsd: Number(entryValue),
        stopPriceUsd: Number(draft.stopPriceUsd),
        slippageTolerancePercent: tolerancePercent,
        executionCostPercent: Number(costValue),
      },
      referencePriceUsd: ladder?.referencePriceUsd ?? detail.referencePriceUsd,
      referenceSource: detail.referenceSource,
      liquidityUsd: detail.concentration.totalUsd,
      topShare: detail.concentration.topShare,
      ladder,
      dimensions,
      overall: highestCategory(dimensions.map((dimension) => dimension.category)),
      sizing: result,
    };
    const existing = readJournal();
    localStorage.setItem(JOURNAL_KEY, JSON.stringify([entry, ...existing].slice(0, 30)));
    window.dispatchEvent(new Event("exitlens-journal"));
    setSavedNote("Paper record saved in this browser.");
    router.push("/journal");
  }

  return (
    <div className="space-y-4">
      <header>
        <Eyebrow>Position planner</Eyebrow>
        <h1 className="mt-1 text-xl font-medium">Maximum defensible position size</h1>
        <p className="mt-1 max-w-xl text-sm text-muted">Long spot check. Slippage tolerance is shared with the exit simulator. The execution cost assumption is yours. When a 1x sell quote is loaded, that field starts from its adverse price impact.</p>
      </header>
      {tokenLoading && !detail ? <Skeleton className="h-6 w-64" /> : null}
      {!detail && !tokenLoading ? <p className="text-sm text-muted">Choose a token on Discover so the exit limit can be applied. <Link className="text-accent" href="/">Discover</Link></p> : null}
      <Panel>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Account equity, USD"><input className={inputClass} inputMode="decimal" value={draft.equityUsd} onChange={(event) => update("equityUsd", event.target.value)} /></Field>
          <Field label="Risk percent"><input className={inputClass} inputMode="decimal" value={draft.riskPercent} onChange={(event) => update("riskPercent", event.target.value)} /></Field>
          <Field label="Entry, USD"><input className={inputClass} inputMode="decimal" value={entryValue} onChange={(event) => update("entryPriceUsd", event.target.value)} /></Field>
          <Field label="Stop, USD"><input className={inputClass} inputMode="decimal" value={draft.stopPriceUsd} onChange={(event) => update("stopPriceUsd", event.target.value)} /></Field>
          <Field label="Slippage tolerance, percent"><p className="num border border-line bg-bg px-3 py-2">{tolerancePercent}</p></Field>
          <Field label="Execution cost assumption, percent"><input className={inputClass} inputMode="decimal" value={costValue} onChange={(event) => update("executionCostPercent", event.target.value)} /></Field>
        </div>
        <p className="mt-3 text-xs text-muted">Change slippage tolerance on the exit simulator. It is {formatPct(tolerancePercent)} now.</p>
      </Panel>
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>Maximum defensible position size</Eyebrow>
            <p className="num mt-2 text-[28px] font-medium text-accent">{result.ok ? formatUsd(result.finalNotionalUsd) : "Unavailable"}</p>
            <p className="num text-sm text-muted">{result.ok ? `${formatPrecise(result.finalTokens)} tokens at the entry${exitLimitPending ? ". Provisional until the exit quotes arrive." : ""}` : result.reason}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Kind kind="simulated" />
            {ladder ? <Timestamp at={ladder.fetchedAt} prefix="Exit quotes" /> : exitLimitPending ? <Skeleton className="h-4 w-36" /> : null}
          </div>
        </div>
        {result.ok ? (
          <dl className="mt-4 grid gap-2 sm:grid-cols-2">
            <Stat label="Risk budget" value={formatUsd(result.riskBudgetUsd)} />
            <Stat label="Size from stop distance" value={formatUsd(result.maxNotionalUsd)} />
            <Stat label="Max units" value={formatPrecise(result.maxTokens)} />
            <Stat label="Max loss, including costs" value={formatUsd(result.maxLossUsd)} />
            <Stat label="Estimated exit cost at the risk-budget size" value={formatUsd(result.estimatedExitCostUsd)} />
            <Stat label="Liquidity-constrained size" value={result.exitLimitUsd == null ? (exitLimitPending ? null : "Unavailable") : formatUsd(result.exitLimitUsd)} />
          </dl>
        ) : null}
        <h2 className="mt-4 text-sm font-medium">Working</h2>
        {result.ok ? (
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm text-muted">
            {result.working.map((line) => <li key={line}>{line}</li>)}
          </ol>
        ) : <p className="mt-2 text-sm text-muted">{result.reason}</p>}
        <button className="mt-4 bg-accent px-4 py-2 text-sm font-semibold text-bg disabled:opacity-40" disabled={!detail} onClick={save}>Save paper record</button>
        {savedNote ? <p className="mt-2 text-sm text-muted">{savedNote}</p> : null}
      </Panel>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="border border-line px-2 py-1.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num text-sm">{value ?? <Skeleton className="mt-1 h-4 w-24" />}</dd>
    </div>
  );
}

export function readJournal(): JournalEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]") as JournalEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export { JOURNAL_KEY };
