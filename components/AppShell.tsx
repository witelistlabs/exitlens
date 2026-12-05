"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Attribution } from "@/components/ui";
import { LogoMark, Wordmark } from "@/components/Logo";
import { useToken } from "@/components/state";
import { maskOffensive } from "@/lib/moderation";

type IconName = "discover" | "risk" | "exit" | "plan" | "wallet" | "journal";

function NavIcon({ name }: { name: IconName }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
      {name === "discover" ? (
        <>
          <circle cx="9" cy="9" r="5.5" {...common} />
          <path d="M13.2 13.2 17 17" {...common} />
        </>
      ) : name === "risk" ? (
        <>
          <path d="M3 16h14" {...common} />
          <path d="M5 13V9M10 13V5M15 13v-6" {...common} />
        </>
      ) : name === "exit" ? (
        <>
          <path d="M4 15c2.5-7 9.5-7 12 0" {...common} />
          <path d="M4 5c2.5 4 9.5 4 12 0" {...common} />
          <rect x="8.5" y="8.5" width="3" height="3" rx="0.6" fill="currentColor" />
        </>
      ) : name === "plan" ? (
        <>
          <rect x="3.5" y="3.5" width="13" height="13" rx="2" {...common} />
          <path d="M7 10h6M10 7v6" {...common} />
        </>
      ) : name === "wallet" ? (
        <>
          <path d="M3.5 6.5h13v9.5h-13z" {...common} />
          <path d="M3.5 6.5 13 3.5v3" {...common} />
          <circle cx="13.2" cy="11.2" r="1" fill="currentColor" />
        </>
      ) : (
        <>
          <path d="M5 3.5h8.5L16 6v10.5H5z" {...common} />
          <path d="M8 9h5M8 12.5h5" {...common} />
        </>
      )}
    </svg>
  );
}

const NAV: Array<{ href: string; label: string; short: string; icon: IconName }> = [
  { href: "/", label: "Discover", short: "Discover", icon: "discover" },
  { href: "/risk", label: "Risk", short: "Risk", icon: "risk" },
  { href: "/exit", label: "Exit Simulator", short: "Exit", icon: "exit" },
  { href: "/plan", label: "Position Planner", short: "Plan", icon: "plan" },
  { href: "/wallet", label: "Wallet scan", short: "Wallet", icon: "wallet" },
  { href: "/journal", label: "Journal", short: "Journal", icon: "journal" },
];

function hrefFor(path: string, mint: string | null) {
  if (!mint || path === "/" || path === "/wallet") return path;
  return `${path}?mint=${encodeURIComponent(mint)}`;
}

export function AppShell({ children, serverDemo }: { children: React.ReactNode; serverDemo: boolean }) {
  const pathname = usePathname();
  const { mint, detail } = useToken();
  const [demo, setDemo] = useState(serverDemo);

  useEffect(() => {
    void fetch("/api/meta")
      .then((response) => response.json())
      .then((body: { demo?: boolean }) => {
        if (typeof body.demo === "boolean") setDemo(body.demo);
      })
      .catch(() => setDemo(serverDemo));
  }, [serverDemo]);

  const symbol = detail && detail.mint === mint ? maskOffensive(detail.symbol) : null;

  return (
    <div className="min-h-screen bg-bg text-ink md:flex">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-bg-2 md:block">
        <div className="sticky top-0 flex h-screen flex-col px-4 py-5">
          <Link href="/" className="px-2" aria-label="ExitLens home">
            <Wordmark />
          </Link>
          <nav className="mt-10 flex flex-col gap-1" aria-label="Main">
            {NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={hrefFor(item.href, mint)}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${active ? "bg-panel text-ink" : "text-muted hover:bg-panel/60 hover:text-ink"}`}
                >
                  {active ? <span className="absolute inset-y-2 left-0 w-[2px] rounded bg-accent" aria-hidden="true" /> : null}
                  <span className={active ? "text-accent" : ""}><NavIcon name={item.icon} /></span>
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto space-y-3 px-2">
            {symbol ? (
              <div className="rounded-md border border-line bg-panel px-3 py-2.5">
                <p className="text-[10px] uppercase tracking-[0.14em] text-muted">Selected token</p>
                <p className="num mt-1 truncate text-sm font-medium">{symbol}</p>
              </div>
            ) : null}
            <p className="text-xs leading-5 text-muted">Know your exit before you enter.</p>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-line bg-bg">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <Link href="/" className="md:hidden" aria-label="ExitLens home">
              <span className="flex items-center gap-2">
                <LogoMark size={26} />
                <span className="text-[13px] font-semibold tracking-[0.2em]">EXITLENS</span>
              </span>
            </Link>
            <p className="hidden text-sm text-muted md:block">Pre-trade exit check for Solana tokens</p>
            <div className="flex items-center gap-2 sm:gap-3">
              {demo ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-warn/60 px-2 py-1 text-xs font-medium text-warn">
                  <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
                  Sample data
                </span>
              ) : null}
              <WalletMultiButton />
            </div>
          </div>
        </header>
        <main className="px-4 py-6 pb-28 sm:px-6 md:pb-10 lg:px-8 lg:py-8">
          <div className="mx-auto max-w-[1180px]">
            {children}
            <Attribution />
          </div>
        </main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-line bg-bg-2 pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={hrefFor(item.href, mint)}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-1 px-1 pb-2.5 pt-2 text-[11px] ${active ? "text-accent" : "text-muted"}`}
            >
              <NavIcon name={item.icon} />
              {item.short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
