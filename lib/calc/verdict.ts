import { pastTolerance } from "@/lib/calc/tolerance";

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

/** The worse of slippage and adverse impact, which is the reading tolerance is checked against. */
export function bindingPercent(size: QuotedSize): number | null {
  const values = [size.slippagePercent, size.adverseImpactPercent].filter(
    (value): value is number => value != null && Number.isFinite(value),
  );
  return values.length ? Math.max(...values) : null;
}
