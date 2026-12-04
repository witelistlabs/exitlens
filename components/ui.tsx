import type { ReactNode } from "react";
import type { Category } from "@/lib/calc/categories";
import { CATEGORY_LABEL } from "@/lib/calc/categories";
import type { DataKind } from "@/lib/calc/dimensions";
import { formatWhen } from "@/lib/format";

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`border border-line bg-panel p-4 ${className}`}>{children}</section>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[11px] uppercase tracking-[0.14em] text-muted">{children}</p>;
}

export function CategoryText({ category }: { category: Category | null }) {
  const label = category ? CATEGORY_LABEL[category] : "Unavailable";
  const tone = category === "high" ? "text-danger" : category === "elevated" ? "text-warn" : "text-ink";
  return <span className={`num font-medium ${tone}`}>{label}</span>;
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
  return <span className="border border-line px-1.5 py-0.5 text-[11px] uppercase tracking-[0.08em] text-muted">{KIND_LABEL[kind]}</span>;
}

export function Timestamp({ at, prefix }: { at: string | null | undefined; prefix?: string }) {
  return (
    <time dateTime={at ?? undefined} className="text-xs text-muted">
      {prefix ? `${prefix} ` : ""}
      {formatWhen(at)}
    </time>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse bg-elevated ${className}`} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}

export const inputClass = "num w-full border border-line bg-bg px-3 py-2 text-ink outline-none";

export function Attribution() {
  return (
    <footer className="mt-8 space-y-2 border-t border-line pt-4 text-xs leading-5 text-muted">
      <p>
        <a className="underline" href="https://www.coingecko.com/?utm_source=exitlens&utm_medium=referral">
          Data provided by Coingecko
        </a>
        {" · "}
        <a className="underline" href="https://www.geckoterminal.com/?utm_source=exitlens&utm_medium=referral">
          On-chain data provided by GeckoTerminal
        </a>
        {" · "}
        <a className="underline" href="https://www.coingecko.com/en/api">
          Powered by Coingecko API
        </a>
      </p>
      <p>Jupiter quotes are point-in-time estimates. ExitLens does not send a swap and does not move mainnet funds.</p>
      <p>ExitLens by Witelist Labs.</p>
    </footer>
  );
}
