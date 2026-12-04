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

export function LadderChart({ rungs, field }: { rungs: QuoteRung[]; field: "proceeds" | "impact" }) {
  const points = rungs.flatMap((rung) => {
    const value = field === "proceeds" ? rung.sell?.proceedsUsd : rung.sell?.adverseImpactPercent;
    if (value == null) return [];
    return [{ x: rung.sizeUsd, y: value }];
  });
  if (points.length < 2) return <p className="text-sm text-muted">Not enough sell quotes to draw this line.</p>;
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const spanY = maxY - minY || 1;
  const spanX = maxX - minX || 1;
  const width = 320;
  const height = 112;
  const path = points
    .map((point, index) => {
      const x = ((point.x - minX) / spanX) * width;
      const y = height - ((point.y - minY) / spanY) * (height - 12) - 6;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-28 w-full" role="img" aria-label={field === "proceeds" ? "Quoted sell proceeds" : "Adverse price impact"}>
      <path d={path} fill="none" stroke="#E7EBEF" strokeWidth="1.5" />
      {points.map((point) => {
        const x = ((point.x - minX) / spanX) * width;
        const y = height - ((point.y - minY) / spanY) * (height - 12) - 6;
        return <circle key={`${point.x}-${point.y}`} cx={x} cy={y} r="2.5" fill="#E7EBEF" />;
      })}
    </svg>
  );
}
