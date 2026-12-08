import { pastTolerance } from "@/lib/calc/tolerance";
import { formatPct } from "@/lib/format";

export type RungStatus = "pending" | "done" | "error";

export type VerdictRung = {
  multiple: number;
  sizeUsd: number;
  status: RungStatus;
  /** True when the rung settled with a usable sell quote. */
  available: boolean;
  slippagePercent: number | null;
  adverseImpactPercent: number | null;
  error?: string | null;
};

export type QuotedSize = {
  sizeUsd: number;
  slippagePercent: number | null;
  adverseImpactPercent: number | null;
};

export type ExitVerdict =
  | { kind: "pending" }
  /** Every quoted size is inside tolerance. `inside` is the largest one. */
  | { kind: "all_inside"; inside: QuotedSize }
  /** Some sizes are inside tolerance. `inside` is the largest one, `outside` the first size past it. */
  | { kind: "limited"; inside: QuotedSize; outside: QuotedSize }
  /** Even the smallest quoted size is past tolerance. */
  | { kind: "none_inside"; outside: QuotedSize }
  /** A sell quote failed before tolerance was crossed, so larger sizes are unconfirmed. */
  | { kind: "unconfirmed"; inside: QuotedSize | null; missingSizeUsd: number; error: string | null };

function quoted(rung: VerdictRung): QuotedSize {
  return { sizeUsd: rung.sizeUsd, slippagePercent: rung.slippagePercent, adverseImpactPercent: rung.adverseImpactPercent };
}

/**
 * Exit capacity from the sell-quote rungs, smallest first. It stays pending until the
 * answer is decided: a later rung only matters while every smaller rung is inside tolerance.
 * Values are used as quoted. Nothing is interpolated between rungs.
 */
export function exitVerdict(rungs: VerdictRung[], tolerancePercent: number): ExitVerdict {
  const sorted = [...rungs].sort((a, b) => a.multiple - b.multiple);
  if (sorted.length === 0) return { kind: "pending" };
  let inside: QuotedSize | null = null;
  for (const rung of sorted) {
    if (rung.status === "pending") return { kind: "pending" };
    if (!rung.available) {
      return { kind: "unconfirmed", inside, missingSizeUsd: rung.sizeUsd, error: rung.error ?? null };
    }
    if (pastTolerance(rung.slippagePercent, rung.adverseImpactPercent, tolerancePercent)) {
      return inside ? { kind: "limited", inside, outside: quoted(rung) } : { kind: "none_inside", outside: quoted(rung) };
    }
    inside = quoted(rung);
  }
  return { kind: "all_inside", inside: inside as QuotedSize };
}

/** The worse of slippage and price impact. On a tie, slippage is the named reading. */
export function bindingReading(size: QuotedSize): { name: "slippage" | "price impact"; percent: number } | null {
  const slip = size.slippagePercent != null && Number.isFinite(size.slippagePercent) ? size.slippagePercent : null;
  const impact = size.adverseImpactPercent != null && Number.isFinite(size.adverseImpactPercent) ? size.adverseImpactPercent : null;
  if (slip == null && impact == null) return null;
  if (slip == null) return { name: "price impact", percent: impact as number };
  if (impact == null || slip >= impact) return { name: "slippage", percent: slip };
  return { name: "price impact", percent: impact };
}

/** The worse of slippage and adverse impact, which is the reading tolerance is checked against. */
export function bindingPercent(size: QuotedSize): number | null {
  return bindingReading(size)?.percent ?? null;
}

/** Names the binding reading, so a headline cannot quote the smaller of the two. */
export function bindingPhrase(size: QuotedSize): string {
  const reading = bindingReading(size);
  if (!reading) return "a reading that is unavailable";
  if (reading.percent <= 0) {
    return reading.name === "price impact" ? "no adverse price impact" : "no slippage against the reference price";
  }
  return `${formatPct(reading.percent)} ${reading.name}`;
}

/** Plain line next to an exit cost: the shown figure is the worse reading. */
export const BINDING_LINE = "ExitLens shows the worse of slippage and price impact, so the cost is never understated.";
