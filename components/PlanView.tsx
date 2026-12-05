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
import { formatNumber, formatPct, formatPrecise, formatUsd } from "@/lib/format";
import { lossPercentOfEquity, rewardToRisk } from "@/lib/calc/costs";
import type { JournalEntry } from "@/lib/journal";
import { usePageToken, useQuotes, useToken } from "@/components/state";
import { maskOffensive } from "@/lib/moderation";
import { buttonClass, Eyebrow, Field, inputClass, Kind, Meter, PageHeader, Panel, PanelHead, Skeleton, Timestamp } from "@/components/ui";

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
  /** Optional. Only used for the reward to risk tile, never for sizing. */
  takeProfitUsd?: string;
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
        ? { ...storedDraft, mint: activeMint, entryPriceUsd: "", stopPriceUsd: "", executionCostPercent: "", takeProfitUsd: "" }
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

  const equity = Number(draft.equityUsd);
  const takeProfit = Number(draft.takeProfitUsd);
  const lossPercent = result.ok ? lossPercentOfEquity(result.finalTokens, result.lossPerTokenUsd, equity) : null;
  const ratio = result.ok && draft.takeProfitUsd ? rewardToRisk(Number(entryValue), takeProfit, result.lossPerTokenUsd) : null;
  const symbol = detail?.symbol ? maskOffensive(detail.symbol) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Position planner"
        title="Maximum defensible position size"
        description={<p className="max-w-xl">Long spot check, capped by the exit liquidity limit.</p>}
        right={
          <>
            <Kind kind="simulated" />
            {ladder ? <Timestamp at={ladder.fetchedAt} prefix="Exit quotes" /> : exitLimitPending ? <Skeleton className="h-4 w-36" /> : null}
          </>
        }
      />
      {tokenLoading && !detail ? <Skeleton className="h-6 w-64" /> : null}
      {!detail && !tokenLoading ? <p className="text-sm text-muted">Choose a token on Discover so the exit limit can be applied. <Link className="text-accent" href="/">Discover</Link></p> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <Panel className="relative overflow-hidden">
              <span className="absolute inset-y-0 left-0 w-[3px] bg-accent" aria-hidden="true" />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Eyebrow>Maximum defensible position size</Eyebrow>
                {result.ok && result.capped ? <span className="rounded border border-warn/50 px-1.5 py-0.5 text-[11px] font-medium text-warn">▲ Capped by exit liquidity</span> : null}
              </div>
              <p className="num mt-3 break-all text-[40px] font-semibold leading-none tracking-[-0.02em] text-accent sm:text-[52px]">{result.ok ? formatUsd(result.finalNotionalUsd) : "Unavailable"}</p>
              <p className="num mt-3 text-sm text-muted">{result.ok ? `${formatPrecise(result.finalTokens)} tokens at the entry${exitLimitPending ? ". Provisional until the exit quotes arrive." : ""}` : result.reason}</p>
              {result.ok ? (
                <div className="mt-5">
                  <div className="mb-1.5 flex justify-between text-xs text-muted">
                    <span>Size from the risk budget {formatUsd(result.maxNotionalUsd)}</span>
                    <span>Exit limit {result.exitLimitUsd == null ? (exitLimitPending ? "loading" : "Unavailable") : formatUsd(result.exitLimitUsd)}</span>
                  </div>
                  <Meter value={result.finalNotionalUsd} max={Math.max(result.maxNotionalUsd, result.exitLimitUsd ?? 0)} tone="bg-accent" marker={result.exitLimitUsd} className="h-2" />
                </div>
              ) : null}
            </Panel>
        </div>
        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Panel>
            <PanelHead eyebrow="Inputs" title={symbol ? `Plan for ${symbol}` : "Your plan"} />
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
              <Field label="Account equity, USD"><input className={inputClass} inputMode="decimal" value={draft.equityUsd} onChange={(event) => update("equityUsd", event.target.value)} /></Field>
              <Field label="Risk percent"><input className={inputClass} inputMode="decimal" value={draft.riskPercent} onChange={(event) => update("riskPercent", event.target.value)} /></Field>
              <Field label="Entry, USD"><input className={inputClass} inputMode="decimal" value={entryValue} onChange={(event) => update("entryPriceUsd", event.target.value)} /></Field>
              <Field label="Stop, USD"><input className={inputClass} inputMode="decimal" value={draft.stopPriceUsd} onChange={(event) => update("stopPriceUsd", event.target.value)} /></Field>
              <div className="col-span-2 lg:col-span-1"><Field label="Take profit, USD (optional)" hint="Only used for reward to risk. It does not change the size.">
                <input className={inputClass} inputMode="decimal" value={draft.takeProfitUsd ?? ""} placeholder="Optional" onChange={(event) => update("takeProfitUsd", event.target.value)} />
              </Field></div>
              <div className="col-span-2 lg:col-span-1"><Field label="Execution cost assumption, percent" hint="Your assumption. It starts from the 1x sell quote’s price impact when one is loaded. Slippage tolerance is shared with the exit simulator."><input className={inputClass} inputMode="decimal" value={costValue} onChange={(event) => update("executionCostPercent", event.target.value)} /></Field></div>
              <div className="col-span-2 lg:col-span-1"><Field label="Slippage tolerance, percent" hint={<>Change slippage tolerance on the <Link className="text-accent" href={activeMint ? `/exit?mint=${encodeURIComponent(activeMint)}` : "/exit"}>exit simulator</Link>. It is {formatPct(tolerancePercent)} now.</>}>
                <p className="num rounded-md border border-line bg-bg-2 px-3 py-2.5 text-[15px] text-muted">{tolerancePercent}</p>
              </Field></div>
            </div>
          </Panel>
        </div>
        <div className="min-w-0 space-y-4 lg:col-start-2 lg:row-start-2">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tile label="Loss at the stop" value={lossPercent == null ? "Unavailable" : formatPct(lossPercent)} sub={result.ok ? `of equity, ${formatUsd(result.finalTokens * result.lossPerTokenUsd)} including exit costs` : undefined} />
            <Tile
              label="Reward to risk"
              value={ratio == null ? (draft.takeProfitUsd ? "Unavailable" : "Add take profit") : `${formatNumber(ratio, 2)} R`}
              sub={ratio == null ? (draft.takeProfitUsd ? "Take profit has to be above the entry." : "Optional input.") : "Gain to take profit per token, over loss per token at the stop"}
              muted={ratio == null}
            />
            <Tile className="col-span-2 sm:col-span-1" label="Units" value={result.ok ? formatPrecise(result.finalTokens) : "Unavailable"} sub={symbol ? `${symbol} at the entry price` : "Tokens at the entry price"} />
          </dl>
          {result.ok ? (
            <Panel>
              <PanelHead eyebrow="Detail" title="Inputs to the size" />
              <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                <Stat label="Risk budget" value={formatUsd(result.riskBudgetUsd)} />
                <Stat label="Size from stop distance" value={formatUsd(result.maxNotionalUsd)} />
                <Stat label="Max units" value={formatPrecise(result.maxTokens)} />
                <Stat label="Max loss, including costs" value={formatUsd(result.maxLossUsd)} />
                <Stat label="Estimated exit cost at the risk-budget size" value={formatUsd(result.estimatedExitCostUsd)} />
                <Stat label="Liquidity-constrained size" value={result.exitLimitUsd == null ? (exitLimitPending ? null : "Unavailable") : formatUsd(result.exitLimitUsd)} />
              </dl>
            </Panel>
          ) : null}
          <Panel>
            <PanelHead eyebrow="Working" title="How the size is set" />
            {result.ok ? (
              <ol className="space-y-2.5 text-sm">
                {result.working.map((line, index) => (
                  <li key={line} className="grid grid-cols-[28px_minmax(0,1fr)] gap-2">
                    <span className="num flex h-6 w-6 items-center justify-center rounded-full border border-line text-[11px] text-muted">{index + 1}</span>
                    <span className="num leading-6 text-muted">{line}</span>
                  </li>
                ))}
                {ratio != null ? (
                  <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-2">
                    <span className="num flex h-6 w-6 items-center justify-center rounded-full border border-line text-[11px] text-muted">{result.working.length + 1}</span>
                    <span className="num leading-6 text-muted">Reward to risk = (take profit minus entry) divided by loss per token = ({formatPrecise(takeProfit)} minus {formatPrecise(Number(entryValue))}) divided by {formatPrecise(result.lossPerTokenUsd)} = {formatNumber(ratio, 2)}.</span>
                  </li>
                ) : null}
              </ol>
            ) : <p className="text-sm text-muted">{result.reason}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
              <button className={buttonClass} disabled={!detail} onClick={save}>Save paper record</button>
              <span className="text-xs text-muted">Saved in this browser only. Nothing is traded.</span>
            </div>
            {savedNote ? <p className="mt-2 text-sm text-muted">{savedNote}</p> : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, sub, muted, className = "" }: { label: string; value: string; sub?: string; muted?: boolean; className?: string }) {
  return (
    <div className={`rounded-lg border border-line bg-panel p-4 ${className}`}>
      <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className={`num mt-2 break-all font-semibold leading-tight ${value.length > 11 ? "text-[20px]" : "text-[24px]"} ${muted ? "text-muted" : "text-ink"}`}>{value}</dd>
      {sub ? <dd className="mt-1 text-xs leading-5 text-muted">{sub}</dd> : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-md border border-line bg-bg-2 px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1 text-sm font-medium">{value ?? <Skeleton className="mt-1 h-4 w-24" />}</dd>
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
