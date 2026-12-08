import { formatBps, formatBpsPct, formatPct, formatPrecise, formatUsd, formatUsdCompact } from "@/lib/format";
import { Skeleton } from "@/components/ui";
import type { Candle, QuoteRung } from "@/lib/types";
import type { RingSegment } from "@/lib/calc/costs";

const INK = "#E7EBEF";
const MUTED = "#8190A3";
const LINE = "#252C35";
const ACCENT = "#B8F36B";
const WARN = "#E5A84B";

export function CloseChart({ candles }: { candles: Candle[] }) {
  const ordered = [...candles].sort((a, b) => a.time - b.time);
  if (ordered.length < 2) return <p className="text-sm text-muted">Not enough closes to draw a line.</p>;
  const closes = ordered.map((candle) => candle.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const width = 640;
  const height = 160;
  const left = 4;
  const right = 4;
  const top = 10;
  const bottom = 22;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const toX = (index: number) => left + (index / (closes.length - 1)) * plotW;
  const toY = (close: number) => top + plotH - ((close - min) / span) * plotH;
  const path = closes.map((close, index) => `${index === 0 ? "M" : "L"}${toX(index).toFixed(1)},${toY(close).toFixed(1)}`).join(" ");
  const area = `${path} L${toX(closes.length - 1).toFixed(1)},${top + plotH} L${toX(0).toFixed(1)},${top + plotH} Z`;
  const first = new Date(ordered[0].time * 1000);
  const last = new Date(ordered[ordered.length - 1].time * 1000);
  const day = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label="Historical daily closes">
        {[0, 0.5, 1].map((step) => (
          <line key={step} x1={left} x2={width - right} y1={top + plotH * step} y2={top + plotH * step} stroke={LINE} strokeWidth="1" strokeDasharray={step === 1 ? undefined : "2 4"} vectorEffect="non-scaling-stroke" />
        ))}
        <path d={area} fill={INK} fillOpacity="0.05" />
        <path d={path} fill="none" stroke={INK} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="num mt-1 flex justify-between text-[11px] text-muted">
        <span>{day(first)}</span>
        <span>High {formatUsd(max)} · Low {formatUsd(min)}</span>
        <span>{day(last)}</span>
      </div>
    </div>
  );
}

/** Unused tolerance: Graphite, clearly darker than every cost segment. */
export const UNUSED = "#2A313A";

export const SEGMENT_STYLE: Record<RingSegment["id"], { label: string; colour: string; past: string }> = {
  impact: { label: "Jupiter price impact", colour: "#8190A3", past: "#E5A84B" },
  fee: { label: "Quote fee", colour: "#E7EBEF", past: "#C98F3E" },
  gap: { label: "Rest of the gap to the reference", colour: "#E5A84B", past: "#A97935" },
};

/**
 * Multi-segment donut for the binding reading against tolerance. Segments add up to the
 * binding reading. The muted remainder runs up to the tolerance. Past tolerance the ring
 * and the label turn amber and the label says so, so colour is never the only signal.
 */
export function CostRing({ segments, bindingBps, toleranceBps, pending, size = 196 }: { segments: RingSegment[]; bindingBps: number | null; toleranceBps: number; pending?: boolean; size?: number }) {
  const stroke = Math.round(size * 0.15);
  const radius = (size - stroke) / 2 - 2;
  const circumference = 2 * Math.PI * radius;
  const centre = size / 2;
  const past = bindingBps != null && bindingBps > toleranceBps;
  const ariaLabel =
    bindingBps == null
      ? "Binding reading unavailable"
      : `${formatBps(bindingBps)} (${formatBpsPct(bindingBps)}) of ${formatBps(toleranceBps)} (${formatBpsPct(toleranceBps)}) tolerance${past ? ", past tolerance" : ""}`;
  const scale = Math.max(toleranceBps, bindingBps ?? 0, 1);
  const visible = segments.filter((segment) => segment.bps > 0);
  const gap = visible.length > 1 ? 2.5 : 0;
  let offset = 0;
  const arcs = visible.map((segment) => {
    const length = (segment.bps / scale) * circumference;
    const arc = { segment, start: offset, length };
    offset += length;
    return arc;
  });
  const used = offset;
  const tolAngle = (Math.min(toleranceBps, scale) / scale) * 360 - 90;
  const tolRad = (tolAngle * Math.PI) / 180;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel}>
        <circle cx={centre} cy={centre} r={radius} fill="none" stroke={LINE} strokeWidth={stroke} />
        {!pending && toleranceBps > 0 && used < (Math.min(toleranceBps, scale) / scale) * circumference ? (
          <circle
            cx={centre}
            cy={centre}
            r={radius}
            fill="none"
            stroke={UNUSED}
            strokeWidth={stroke}
            strokeDasharray={`${(Math.min(toleranceBps, scale) / scale) * circumference - used} ${circumference}`}
            strokeDashoffset={-used}
            transform={`rotate(-90 ${centre} ${centre})`}
          />
        ) : null}
        {!pending
          ? arcs.map(({ segment, start, length }) => (
              <circle
                key={segment.id}
                cx={centre}
                cy={centre}
                r={radius}
                fill="none"
                stroke={past ? SEGMENT_STYLE[segment.id].past : SEGMENT_STYLE[segment.id].colour}
                strokeWidth={stroke}
                strokeDasharray={`${Math.max(length - gap, 0.5)} ${circumference}`}
                strokeDashoffset={-start}
                transform={`rotate(-90 ${centre} ${centre})`}
              >
                <title>{`${SEGMENT_STYLE[segment.id].label}: ${formatBps(segment.bps)} (${formatBpsPct(segment.bps)})`}</title>
              </circle>
            ))
          : null}
        {!pending && toleranceBps > 0 ? (
          <line
            x1={centre + Math.cos(tolRad) * (radius - stroke / 2 - 4)}
            y1={centre + Math.sin(tolRad) * (radius - stroke / 2 - 4)}
            x2={centre + Math.cos(tolRad) * (radius + stroke / 2 + 2)}
            y2={centre + Math.sin(tolRad) * (radius + stroke / 2 + 2)}
            stroke={past ? WARN : INK}
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {pending ? (
          <Skeleton className="h-8 w-24" />
        ) : (
          <>
            <span className="text-[10px] font-medium uppercase leading-none tracking-[0.14em] text-muted">Total</span>
            <span className={`num mt-0.5 font-semibold leading-none tracking-[-0.02em] ${past ? "text-warn" : "text-ink"}`} style={{ fontSize: size * 0.18 }}>
              {bindingBps == null ? "n/a" : formatBps(Math.max(bindingBps, 0)).replace(" bps", "")}
            </span>
            {bindingBps != null ? (
              <span className="num mt-1 text-[10px] leading-none text-muted">{formatBpsPct(Math.max(bindingBps, 0))}</span>
            ) : null}
            <span className="mt-0.5 text-[10px] font-medium uppercase leading-none tracking-[0.12em] text-muted">bps</span>
            <span className={`num mt-1 text-[10px] leading-tight ${past ? "font-medium text-warn" : "text-muted"}`}>
              {past ? (
                <>▲ Past<br />tolerance</>
              ) : (
                <>
                  <span className="whitespace-nowrap">of {formatBps(toleranceBps)} ({formatBpsPct(toleranceBps)})</span>
                  <br />
                  tolerance
                </>
              )}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

type SizePoint = { multiple: number; sizeUsd: number; proceeds: number | null; impact: number | null; slippage: number | null };

/**
 * Quoted proceeds and readings against size. Bars are the quoted sell proceeds, the dashed
 * line is the size at the reference price, so the gap is the shortfall. Nothing is interpolated.
 */
export function SizeChart({
  rungs,
  sizes,
  mode,
  tolerancePercent,
  selected,
  onSelect,
  narrow = false,
}: {
  narrow?: boolean;
  rungs: QuoteRung[];
  sizes: Array<{ multiple: number; sizeUsd: number }>;
  mode: "proceeds" | "impact";
  tolerancePercent: number;
  selected: number;
  onSelect?: (multiple: number) => void;
}) {
  const points: SizePoint[] = sizes.map((size) => {
    const rung = rungs.find((item) => item.multiple === size.multiple);
    return {
      multiple: size.multiple,
      sizeUsd: size.sizeUsd,
      proceeds: rung?.sell?.proceedsUsd ?? null,
      impact: rung?.sell?.adverseImpactPercent ?? null,
      slippage: rung?.sell?.slippageVsReferencePercent ?? null,
    };
  });
  const width = narrow ? 360 : 640;
  const height = narrow ? 220 : 240;
  const left = narrow ? 50 : 56;
  const right = 12;
  const top = 16;
  const bottom = 34;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const slot = plotW / Math.max(points.length, 1);
  const barW = Math.min(64, slot * 0.46);
  const centre = (index: number) => left + slot * index + slot / 2;

  const values =
    mode === "proceeds"
      ? points.flatMap((point) => [point.sizeUsd, point.proceeds ?? 0])
      : [...points.flatMap((point) => [point.impact ?? 0, point.slippage ?? 0]), tolerancePercent];
  const maxValue = Math.max(...values, mode === "proceeds" ? 1 : 0.01);
  const topValue = maxValue * 1.12;
  const toY = (value: number) => top + plotH - (Math.max(0, value) / topValue) * plotH;
  const fmt = (value: number) => (mode === "proceeds" ? formatUsdCompact(value) : formatPct(value));
  const grid = [0, 0.25, 0.5, 0.75, 1].map((step) => step * topValue);

  const linePoints = (pick: (point: SizePoint) => number | null) =>
    points
      .map((point, index) => ({ x: centre(index), value: pick(point) }))
      .filter((point): point is { x: number; value: number } => point.value != null && Number.isFinite(point.value));
  const pathOf = (list: Array<{ x: number; value: number }>) => list.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${toY(point.value).toFixed(1)}`).join(" ");

  const reference = linePoints((point) => point.sizeUsd);
  const impact = linePoints((point) => point.impact);
  const slippage = linePoints((point) => point.slippage);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={mode === "proceeds" ? "Quoted sell proceeds against size, axis from zero" : "Sell slippage and price impact against size, axis from zero"}>
      {grid.map((value, index) => (
        <g key={index}>
          <line x1={left} x2={width - right} y1={toY(value)} y2={toY(value)} stroke={LINE} strokeWidth="1" strokeDasharray={index === 0 ? undefined : "2 4"} />
          <text x={left - 8} y={toY(value) + 3} textAnchor="end" fontSize="10" fill={MUTED} className="num">{index === 0 ? (mode === "proceeds" ? "US$0" : "0%") : fmt(value)}</text>
        </g>
      ))}
      {mode === "impact" && tolerancePercent > 0 ? (
        <g>
          <line x1={left} x2={width - right} y1={toY(tolerancePercent)} y2={toY(tolerancePercent)} stroke={WARN} strokeWidth="1.5" strokeDasharray="6 4" />
          <text x={width - right} y={toY(tolerancePercent) - 6} textAnchor="end" fontSize="10" fill={WARN}>Tolerance {formatPct(tolerancePercent)}</text>
        </g>
      ) : null}
      {points.map((point, index) => {
        const active = point.multiple === selected;
        const x = centre(index);
        return (
          <g key={point.multiple} onClick={onSelect ? () => onSelect(point.multiple) : undefined} style={onSelect ? { cursor: "pointer" } : undefined}>
            <rect x={x - slot / 2 + 2} y={top} width={slot - 4} height={plotH} fill={active ? INK : "transparent"} fillOpacity={active ? 0.03 : 0} rx="6" />
            {mode === "proceeds" ? (
              point.proceeds != null ? (
                <rect x={x - barW / 2} y={toY(point.proceeds)} width={barW} height={Math.max(1, toY(0) - toY(point.proceeds))} rx="3" fill={active ? ACCENT : INK} fillOpacity={active ? 1 : 0.28}>
                  <title>{`${point.multiple}x, ${formatUsd(point.sizeUsd)}: quoted proceeds ${formatUsd(point.proceeds)}`}</title>
                </rect>
              ) : (
                <rect x={x - barW / 2} y={top + plotH - 24} width={barW} height={24} rx="3" fill={LINE} className="animate-pulse" />
              )
            ) : null}
            <text x={x} y={height - 16} textAnchor="middle" fontSize="11" fill={active ? INK : MUTED} fontWeight={active ? 600 : 400}>{point.multiple}x</text>
            <text x={x} y={height - 3} textAnchor="middle" fontSize="10" fill={MUTED} className="num">{formatUsdCompact(point.sizeUsd)}</text>
          </g>
        );
      })}
      {mode === "proceeds" && reference.length > 1 ? (
        <>
          <path d={pathOf(reference)} fill="none" stroke={MUTED} strokeWidth="1.25" strokeDasharray="4 4" />
          {reference.map((point) => <circle key={point.x} cx={point.x} cy={toY(point.value)} r="2.5" fill={MUTED} />)}
        </>
      ) : null}
      {mode === "impact" ? (
        <>
          {slippage.length > 1 ? <path d={pathOf(slippage)} fill="none" stroke={INK} strokeWidth="2" /> : null}
          {slippage.map((point) => <rect key={`s${point.x}`} x={point.x - 3.5} y={toY(point.value) - 3.5} width="7" height="7" rx="1" fill={INK} />)}
          {impact.length > 1 ? <path d={pathOf(impact)} fill="none" stroke={ACCENT} strokeWidth="2" strokeDasharray="1 0" /> : null}
          {impact.map((point) => <circle key={`i${point.x}`} cx={point.x} cy={toY(point.value)} r="4" fill={ACCENT} />)}
        </>
      ) : null}
    </svg>
  );
}

export function tokensText(value: number | null | undefined) {
  return value == null ? "Unavailable" : formatPrecise(value);
}
