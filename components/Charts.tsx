import { formatPct, formatUsdCompact } from "@/lib/format";
import { Skeleton } from "@/components/ui";
import type { Candle, QuoteRung } from "@/lib/types";

export function CloseChart({ candles }: { candles: Candle[] }) {
  const ordered = [...candles].sort((a, b) => a.time - b.time);
  if (ordered.length < 2) return <p className="text-sm text-muted">Not enough closes to draw a line.</p>;
  const closes = ordered.map((candle) => candle.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const width = 320;
  const height = 112;
  const path = closes
    .map((close, index) => {
      const x = (index / (closes.length - 1)) * width;
      const y = height - ((close - min) / span) * (height - 8) - 4;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-28 w-full" role="img" aria-label="Historical daily closes">
      <path d={path} fill="none" stroke="#E7EBEF" strokeWidth="1.5" />
    </svg>
  );
}

export function LadderChart({
  rungs,
  field,
  pending = 0,
  sizes,
}: {
  rungs: QuoteRung[];
  field: "proceeds" | "impact";
  pending?: number;
  /** Every size in the ladder, pending ones included, so points land in place as they arrive. */
  sizes?: number[];
}) {
  const points = rungs
    .flatMap((rung) => {
      const value = field === "proceeds" ? rung.sell?.proceedsUsd : rung.sell?.adverseImpactPercent;
      if (value == null || !Number.isFinite(value)) return [];
      return [{ x: rung.sizeUsd, y: value }];
    })
    .sort((a, b) => a.x - b.x);
  if (points.length < 2) {
    if (pending > 0) return <Skeleton className="h-28" />;
    return <p className="text-sm text-muted">Not enough sell quotes to draw this line.</p>;
  }
  // The y axis starts at 0, so small differences between quoted sizes are not magnified.
  const maxY = Math.max(...points.map((point) => point.y), 0);
  const topY = maxY > 0 ? maxY * 1.15 : 1;
  const xs = [...points.map((point) => point.x), ...(sizes ?? [])];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const spanX = maxX - minX || 1;
  const width = 320;
  const height = 120;
  const left = 52;
  const right = 8;
  const top = 8;
  const bottom = 18;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const toX = (x: number) => left + ((x - minX) / spanX) * plotW;
  const toY = (y: number) => top + plotH - (y / topY) * plotH;
  const label = (value: number) => (field === "proceeds" ? formatUsdCompact(value) : formatPct(value));
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${toX(point.x).toFixed(1)},${toY(point.y).toFixed(1)}`).join(" ");
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-32 w-full" role="img" aria-label={field === "proceeds" ? "Quoted sell proceeds by size" : "Adverse price impact by size, axis from zero"}>
        <line x1={left} y1={toY(0)} x2={width - right} y2={toY(0)} stroke="#252C35" strokeWidth="1" />
        <line x1={left} y1={top} x2={left} y2={toY(0)} stroke="#252C35" strokeWidth="1" />
        <text x={left - 4} y={toY(0) + 3} textAnchor="end" fontSize="9" fill="#8190A3">{field === "proceeds" ? "US$0" : "0%"}</text>
        <text x={left - 4} y={toY(maxY) + 3} textAnchor="end" fontSize="9" fill="#8190A3">{label(maxY)}</text>
        <line x1={left} y1={toY(maxY)} x2={width - right} y2={toY(maxY)} stroke="#252C35" strokeWidth="1" strokeDasharray="2 3" />
        <text x={left} y={height - 4} textAnchor="start" fontSize="9" fill="#8190A3">{formatUsdCompact(minX)}</text>
        <text x={width - right} y={height - 4} textAnchor="end" fontSize="9" fill="#8190A3">{formatUsdCompact(maxX)}</text>
        <path d={path} fill="none" stroke="#E7EBEF" strokeWidth="1.5" />
        {points.map((point) => (
          <circle key={`${point.x}-${point.y}`} cx={toX(point.x)} cy={toY(point.y)} r="2.5" fill="#E7EBEF">
            <title>{`${formatUsdCompact(point.x)}: ${label(point.y)}`}</title>
          </circle>
        ))}
      </svg>
      {pending > 0 ? <p className="text-xs text-muted">Waiting on {pending} more {pending === 1 ? "size" : "sizes"}.</p> : null}
    </div>
  );
}
