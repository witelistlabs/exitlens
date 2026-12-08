import type { ReactNode } from "react";
import type { Category } from "@/lib/calc/categories";
import { CATEGORY_LABEL } from "@/lib/calc/categories";
import type { DataKind } from "@/lib/calc/dimensions";
import { formatWhen } from "@/lib/format";

export function Panel({ children, className = "", as = "section", flush = false }: { children: ReactNode; className?: string; as?: "section" | "div" | "article"; flush?: boolean }) {
  const Tag = as;
  return <Tag className={`rounded-lg border border-line bg-panel ${flush ? "" : "p-4 sm:p-5"} ${className}`}>{children}</Tag>;
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[11px] font-medium uppercase tracking-[0.14em] text-muted ${className}`}>{children}</p>;
}

export function PanelHead({ title, eyebrow, right, children }: { title?: ReactNode; eyebrow?: ReactNode; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        {title ? <h2 className={`${eyebrow ? "mt-1 " : ""}text-[15px] font-medium text-ink`}>{title}</h2> : null}
        {children}
      </div>
      {right ? <div className="flex flex-wrap items-center gap-2">{right}</div> : null}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, right }: { eyebrow: string; title: ReactNode; description?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.01em] text-ink sm:text-[28px]">{title}</h1>
        {description ? <div className="mt-2 text-sm leading-6 text-muted">{description}</div> : null}
      </div>
      {right ? <div className="flex flex-wrap items-center gap-2">{right}</div> : null}
    </header>
  );
}

/** Category tone. Colour is paired with a shape and the label text, never used alone. */
export function categoryTone(category: Category | null) {
  if (category === "high") return { text: "text-danger", bar: "bg-danger", border: "border-danger/50", dot: "bg-danger" };
  if (category === "elevated") return { text: "text-warn", bar: "bg-warn", border: "border-warn/50", dot: "bg-warn" };
  if (category === "moderate") return { text: "text-ink", bar: "bg-muted", border: "border-line", dot: "bg-muted" };
  if (category === "low") return { text: "text-ink", bar: "bg-ink/70", border: "border-line", dot: "bg-ink/70" };
  return { text: "text-muted", bar: "bg-line", border: "border-line", dot: "bg-line" };
}

const CATEGORY_LEVEL: Record<Category, number> = { low: 1, moderate: 2, elevated: 3, high: 4 };

/** Four small steps that fill with the category, so the level reads without colour. */
export function LevelSteps({ category }: { category: Category | null }) {
  const level = category ? CATEGORY_LEVEL[category] : 0;
  const tone = categoryTone(category);
  return (
    <span className="inline-flex items-end gap-[2px]" aria-hidden="true">
      {[1, 2, 3, 4].map((step) => (
        <span key={step} className={`w-[3px] rounded-[1px] ${step <= level ? tone.dot : "bg-line"}`} style={{ height: 4 + step * 2 }} />
      ))}
    </span>
  );
}

export function CategoryText({ category }: { category: Category | null }) {
  const label = category ? CATEGORY_LABEL[category] : "Unavailable";
  return <span className={`num font-medium ${categoryTone(category).text}`}>{label}</span>;
}

export function CategoryPill({ category, prefix, compact = false }: { category: Category | null; prefix?: string; compact?: boolean }) {
  const label = category ? CATEGORY_LABEL[category] : "Unavailable";
  const tone = categoryTone(category);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border ${tone.border} bg-bg font-medium ${tone.text} ${compact ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-1 text-xs"}`}>
      <LevelSteps category={category} />
      {prefix ? <span className="text-muted">{prefix}</span> : null}
      {label}
    </span>
  );
}

const KIND_LABEL: Record<DataKind, string> = {
  observed: "Observed",
  indicative: "Indicative",
  estimated: "Estimated",
  simulated: "Simulated",
  historical: "Historical",
  live_executable: "Live executable",
  sample: "Sample",
  unavailable: "Unavailable",
};

export function Kind({ kind }: { kind: DataKind }) {
  const sample = kind === "sample";
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] ${sample ? "border-warn/50 text-warn" : "border-line text-muted"}`}>
      {KIND_LABEL[kind]}
    </span>
  );
}

export function Timestamp({ at, prefix }: { at: string | null | undefined; prefix?: string }) {
  return (
    <time dateTime={at ?? undefined} className="num text-xs text-muted">
      {prefix ? `${prefix} ` : ""}
      {formatWhen(at)}
    </time>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-elevated ${className}`} />;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "num w-full rounded-md border border-line bg-bg px-3 py-2.5 text-[15px] text-ink outline-none transition-colors placeholder:text-muted/60 hover:border-[#323b46] focus:border-accent/60";

export const buttonClass = "inline-flex items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-bg transition-colors hover:bg-[#c8f58a] disabled:opacity-40";
export const ghostButtonClass = "inline-flex items-center justify-center gap-2 rounded-md border border-line bg-bg px-3 py-2 text-sm text-ink transition-colors hover:border-[#323b46] hover:bg-elevated disabled:opacity-40";

/** A horizontal meter. Value and max are in the same unit. An optional marker shows a limit. */
export function Meter({ value, max, tone = "bg-ink", marker, className = "h-1.5", label }: { value: number | null; max: number; tone?: string; marker?: number | null; className?: string; label?: string }) {
  const width = value == null || !(max > 0) ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  const markerAt = marker == null || !(max > 0) ? null : Math.max(0, Math.min(100, (marker / max) * 100));
  return (
    <div className={`relative w-full rounded-full bg-bg ${className}`} role={label ? "img" : undefined} aria-label={label}>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
      {markerAt != null ? <div className="absolute -top-1 -bottom-1 w-[2px] rounded bg-ink/80" style={{ left: `calc(${markerAt}% - 1px)` }} /> : null}
    </div>
  );
}

export function Stat({ label, value, sub, className = "" }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={`rounded-md border border-line bg-bg-2 px-3 py-2.5 ${className}`}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1 text-[15px] font-medium text-ink">{value}</dd>
      {sub ? <dd className="mt-0.5 text-xs text-muted">{sub}</dd> : null}
    </div>
  );
}

export { TokenAvatar } from "@/components/TokenAvatar";

export function Attribution() {
  return (
    <footer className="mt-12 space-y-2 border-t border-line pt-5 text-xs leading-5 text-muted">
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <a className="underline decoration-line underline-offset-2 hover:text-ink" href="https://www.coingecko.com/?utm_source=exitlens&utm_medium=referral">
          Data provided by Coingecko
        </a>
        <a className="underline decoration-line underline-offset-2 hover:text-ink" href="https://www.geckoterminal.com/?utm_source=exitlens&utm_medium=referral">
          On-chain data provided by GeckoTerminal
        </a>
        <a className="underline decoration-line underline-offset-2 hover:text-ink" href="https://www.coingecko.com/en/api">
          Powered by Coingecko API
        </a>
        <a className="underline decoration-line underline-offset-2 hover:text-ink" href="https://github.com/witelistlabs/exitlens">
          Code on GitHub
        </a>
      </p>
      <p>Built for CoinGecko Long Tail 2026</p>
      <p>Jupiter quotes are point-in-time estimates. ExitLens does not send a swap and does not move mainnet funds.</p>
      <p>ExitLens by Witelist Labs.</p>
    </footer>
  );
}

/** Inside or past the slippage tolerance. Inside is neutral, never green; past is amber with a glyph. */
export function ToleranceTag({ status, short = false }: { status: "inside" | "past" | "unavailable" | "pending"; short?: boolean }) {
  if (status === "pending") return <span className="text-xs text-muted">Quoting</span>;
  if (status === "unavailable") return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted"><span aria-hidden="true">○</span>Unavailable</span>;
  if (status === "past") {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-warn/50 px-1.5 py-0.5 text-xs font-medium text-warn">
        <span aria-hidden="true">▲</span>{short ? "Past" : "Past tolerance"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-line px-1.5 py-0.5 text-xs font-medium text-ink">
      <span aria-hidden="true" className="text-muted">●</span>{short ? "Inside" : "Inside tolerance"}
    </span>
  );
}
