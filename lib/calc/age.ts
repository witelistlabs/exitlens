const DAY_MS = 86_400_000;

export function ageDays(createdAtIso: string | null, nowMs: number): number | null {
  if (!createdAtIso) return null;
  const created = Date.parse(createdAtIso);
  if (Number.isNaN(created) || !Number.isFinite(nowMs)) return null;
  return (nowMs - created) / DAY_MS;
}
