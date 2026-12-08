/** Position size carried into the Exit Simulator. The bag value is rounded to cents, which is how the bag itself is quoted. */
export function exitHref(mint: string, sizeUsd?: number | null): string {
  const params = new URLSearchParams({ mint });
  if (sizeUsd != null && Number.isFinite(sizeUsd) && sizeUsd > 0) {
    params.set("size", String(Math.round(sizeUsd * 100) / 100));
  }
  return `/exit?${params.toString()}`;
}

/** Position size from the exit page query. Missing or unusable values leave the current size alone. */
export function positionSizeFromQuery(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === "") return null;
  const size = Number(raw);
  if (!Number.isFinite(size) || size <= 0) return null;
  return size;
}
