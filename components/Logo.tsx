/** The ExitLens mark: two lens arcs around an exit square, drawn on a 1024 grid. */
const ARCS =
  "M 219.088 430.08 A 22 22 0 0 1 198.355 400.724 A 332.8 332.8 0 0 1 825.645 400.724 A 22 22 0 0 1 804.912 430.08 L 730.728 430.08 A 22 22 0 0 1 710.857 417.521 A 220.16 220.16 0 0 0 313.143 417.521 A 22 22 0 0 1 293.272 430.08 Z M 219.088 593.92 A 22 22 0 0 0 198.355 623.276 A 332.8 332.8 0 0 0 825.645 623.276 A 22 22 0 0 0 804.912 593.92 L 730.728 593.92 A 22 22 0 0 0 710.857 606.479 A 220.16 220.16 0 0 1 313.143 606.479 A 22 22 0 0 0 293.272 593.92 Z";

export function LogoMark({ size = 28, tile = true, className = "" }: { size?: number; tile?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" className={className} aria-hidden="true" focusable="false">
      {tile ? <rect x="4" y="4" width="1016" height="1016" rx="221.28" fill="#0B0D10" stroke="#252C35" strokeWidth="24" /> : null}
      <path d={ARCS} fill="#B8F36B" />
      <rect x="430.08" y="430.08" width="163.84" height="163.84" rx="22" fill="#B8F36B" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={28} />
      <span className="leading-none">
        <span className="block text-[13px] font-semibold tracking-[0.2em] text-ink">EXITLENS</span>
        <span className="mt-1 block text-[10px] tracking-[0.04em] text-muted">by Witelist Labs</span>
      </span>
    </span>
  );
}
