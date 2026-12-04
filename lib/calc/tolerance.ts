export function pastTolerance(
  slippagePercent: number | null,
  adverseImpactPercent: number | null,
  tolerancePercent: number,
): boolean {
  if (!Number.isFinite(tolerancePercent)) return false;
  if (slippagePercent != null && Number.isFinite(slippagePercent) && slippagePercent > tolerancePercent) return true;
  if (
    adverseImpactPercent != null &&
    Number.isFinite(adverseImpactPercent) &&
    adverseImpactPercent > tolerancePercent
  ) {
    return true;
  }
  return false;
}
