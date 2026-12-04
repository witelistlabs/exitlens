"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Attribution } from "@/components/ui";
import { useToken } from "@/components/state";

const NAV = [
  { href: "/", label: "Discover" },
  { href: "/risk", label: "Risk" },
  { href: "/exit", label: "Exit Simulator" },
  { href: "/plan", label: "Position Planner" },
  { href: "/journal", label: "Journal" },
];

function hrefFor(path: string, mint: string | null) {
  if (!mint || path === "/") return path;
  return `${path}?mint=${encodeURIComponent(mint)}`;
}

export function AppShell({ children, serverDemo }: { children: React.ReactNode; serverDemo: boolean }) {
  const pathname = usePathname();
  const { mint } = useToken();
  const [demo, setDemo] = useState(serverDemo);

  useEffect(() => {
    void fetch("/api/meta")
      .then((response) => response.json())
      .then((body: { demo?: boolean }) => {
        if (typeof body.demo === "boolean") setDemo(body.demo);
      })
      .catch(() => setDemo(serverDemo));
  }, [serverDemo]);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-line bg-bg-2 px-3 py-4 md:flex">
        <div className="px-2 text-sm font-semibold tracking-[0.18em]">EXITLENS</div>
        <p className="mt-1 px-2 text-xs text-muted">by Witelist Labs</p>
        <nav className="mt-8 flex flex-col gap-1">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={hrefFor(item.href, mint)}
                className={`border-l-2 px-3 py-2 text-sm ${active ? "border-accent text-accent" : "border-transparent text-muted"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <header className="sticky top-0 z-20 border-b border-line bg-bg md:pl-56">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="text-sm font-semibold tracking-[0.18em] md:hidden">EXITLENS</div>
          <p className="hidden text-sm text-muted md:block">Know your exit before you enter.</p>
          <div className="flex items-center gap-3">
            {demo ? <span className="border border-warn px-2 py-1 text-xs text-warn">Sample data</span> : null}
            <WalletMultiButton />
          </div>
        </div>
      </header>
      <main className="px-4 py-4 pb-24 md:pl-60 md:pb-8">
        <div className="mx-auto max-w-5xl">
          {children}
          <Attribution />
        </div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-bg-2 md:hidden">
        {NAV.map((item) => {
          const active = pathname === item.href;
          const short = item.label === "Exit Simulator" ? "Exit" : item.label === "Position Planner" ? "Plan" : item.label;
          return (
            <Link key={item.href} href={hrefFor(item.href, mint)} className={`px-1 py-3 text-center text-[11px] ${active ? "text-accent" : "text-muted"}`}>
              {short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
