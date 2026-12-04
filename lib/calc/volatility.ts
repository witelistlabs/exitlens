export type ReturnStats = {
  meanAbsoluteReturn: number | null;
  returnCount: number;
};

export function meanAbsoluteReturn(closesInTimeOrder: number[]): ReturnStats {
  const returns: number[] = [];
  for (let index = 1; index < closesInTimeOrder.length; index += 1) {
    const previous = closesInTimeOrder[index - 1];
    const next = closesInTimeOrder[index];
    if (!(previous > 0) || !Number.isFinite(next)) continue;
    returns.push(Math.abs((next - previous) / previous));
  }
  if (returns.length === 0) return { meanAbsoluteReturn: null, returnCount: 0 };
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  return { meanAbsoluteReturn: mean, returnCount: returns.length };
}
