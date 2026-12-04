/** Recorded sample curve used only when DEMO_MODE is on. It is not a live market. */
export function sampleAdverseImpactPercent(sizeUsd: number, side: "sell" | "buy"): number {
  const scale = side === "sell" ? 0.35 : 0.3;
  const base = side === "sell" ? 0.12 : 0.1;
  const power = side === "sell" ? 1.15 : 1.1;
  const impact = base + (sizeUsd / 1000) ** power * scale;
  return Math.round(impact * 10_000) / 10_000;
}
