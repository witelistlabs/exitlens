/**
 * Detail a page may render. The page mint wins, and another token's detail is never returned.
 */
export function detailForPage<T extends { mint: string }>(
  pageMint: string | null,
  selectedMint: string | null,
  detail: T | null,
): T | null {
  if (!detail) return null;
  const page = pageMint?.trim() || null;
  const selected = selectedMint?.trim() || null;
  if (page && selected !== page) return null;
  const wanted = page ?? selected;
  if (!wanted || detail.mint !== wanted) return null;
  return detail;
}

/**
 * Quotes a page may render beside its token. A quote for a different mint is dropped,
 * including when the ladder arrived late. Missing quotes stay missing so the page can say so.
 */
export function quotesForPage<L extends { mint: string }, R>(
  pageMint: string,
  quotedMint: string | null,
  ladder: L | null,
  rungs: R[],
): { ready: boolean; ladder: L | null; rungs: R[] } {
  const mismatch = (quotedMint != null && quotedMint !== pageMint) || (ladder != null && ladder.mint !== pageMint);
  if (mismatch) return { ready: false, ladder: null, rungs: [] };
  return { ready: true, ladder, rungs };
}

/** A token response lands only for the latest request, and only when it names that mint. */
export function acceptTokenResponse(
  requestId: number,
  currentId: number,
  requestedMint: string,
  responseMint: string | null | undefined,
): boolean {
  return requestId === currentId && responseMint === requestedMint;
}

/**
 * A quote rung lands only for the in-flight generation of that mint.
 * Aborted requests and responses for a mint you have left are ignored.
 * Errors from this request have no mint payload, so set requireMint only for a quote body.
 */
export function acceptSettledQuote(input: {
  aborted: boolean;
  requestGeneration: number;
  entryGeneration: number | null;
  requestedMint: string;
  responseMint?: string | null;
  requireMint: boolean;
}): boolean {
  if (input.aborted) return false;
  if (input.entryGeneration == null || input.entryGeneration !== input.requestGeneration) return false;
  if (input.requireMint && input.responseMint !== input.requestedMint) return false;
  return true;
}

/** On a direct open, the mint in the URL wins over the mint remembered from an earlier token. */
export function bootMint(urlMint: string | null | undefined, savedMint: string | null | undefined): string | null {
  const url = urlMint?.trim() || null;
  if (url) return url;
  const saved = savedMint?.trim() || null;
  return saved;
}
