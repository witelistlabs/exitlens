import { describe, expect, it } from "vitest";
import { acceptSettledQuote, acceptTokenResponse, bootMint, detailForPage, quotesForPage } from "@/lib/page-token";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const OTHER = "ATLASXmbPQxBUYbxPsV97usA3fPQYEqzQBUHgiFCUsXx";

describe("direct token navigation", () => {
  const bonk = { mint: BONK, price: 0.000001904 };
  const other = { mint: OTHER, price: 1 };

  it("never shows the previous token once the page mint has changed", () => {
    expect(detailForPage(OTHER, BONK, bonk)).toBeNull();
    expect(detailForPage(OTHER, OTHER, bonk)).toBeNull();
    expect(detailForPage(OTHER, OTHER, other)).toEqual(other);
    expect(detailForPage(null, BONK, bonk)).toEqual(bonk);
  });

  it("drops quotes that belong to the token you left", () => {
    const ladder = { mint: BONK, rungs: [{ multiple: 1 }] };
    const rungs = [{ multiple: 1, slippage: 0.07 }];
    expect(quotesForPage(OTHER, BONK, ladder, rungs)).toEqual({ ready: false, ladder: null, rungs: [] });
    expect(quotesForPage(OTHER, OTHER, ladder, rungs)).toEqual({ ready: false, ladder: null, rungs: [] });
    expect(quotesForPage(OTHER, OTHER, { mint: OTHER }, rungs)).toEqual({ ready: true, ladder: { mint: OTHER }, rungs });
    expect(quotesForPage(OTHER, null, null, [])).toEqual({ ready: true, ladder: null, rungs: [] });
  });

  it("ignores a late token response after the request has moved on", () => {
    expect(acceptTokenResponse(1, 2, BONK, BONK)).toBe(false);
    expect(acceptTokenResponse(2, 2, OTHER, BONK)).toBe(false);
    expect(acceptTokenResponse(2, 2, OTHER, OTHER)).toBe(true);
  });

  it("ignores a late or aborted quote for the previous token", () => {
    const base = { requestGeneration: 5, entryGeneration: 5, requestedMint: OTHER, aborted: false };
    expect(acceptSettledQuote({ ...base, aborted: true, responseMint: OTHER, requireMint: true })).toBe(false);
    expect(acceptSettledQuote({ ...base, entryGeneration: 4, responseMint: OTHER, requireMint: true })).toBe(false);
    expect(acceptSettledQuote({ ...base, responseMint: BONK, requireMint: true })).toBe(false);
    expect(acceptSettledQuote({ ...base, responseMint: undefined, requireMint: true })).toBe(false);
    expect(acceptSettledQuote({ ...base, responseMint: OTHER, requireMint: true })).toBe(true);
    expect(acceptSettledQuote({ ...base, responseMint: undefined, requireMint: false })).toBe(true);
  });

  it("opens the mint in the URL rather than the previously saved mint", () => {
    expect(bootMint(OTHER, BONK)).toBe(OTHER);
    expect(bootMint("  ", BONK)).toBe(BONK);
    expect(bootMint(null, BONK)).toBe(BONK);
    expect(bootMint(null, "  ")).toBeNull();
  });
});
