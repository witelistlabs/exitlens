import { describe, expect, it } from "vitest";
import { volatilityCategory } from "@/lib/calc/categories";
import { meanAbsoluteReturn } from "@/lib/calc/volatility";

describe("volatility", () => {
  it("averages absolute close-to-close returns in time order", () => {
    const stats = meanAbsoluteReturn([100, 110, 99]);
    expect(stats.returnCount).toBe(2);
    expect(stats.meanAbsoluteReturn).toBeCloseTo(0.1);
  });

  it("skips a non-positive previous close", () => {
    const stats = meanAbsoluteReturn([0, 10, 12]);
    expect(stats.returnCount).toBe(1);
    expect(stats.meanAbsoluteReturn).toBeCloseTo(0.2);
  });

  it("bands the mean only when five returns exist", () => {
    expect(volatilityCategory(0.029, 5)).toBe("low");
    expect(volatilityCategory(0.03, 5)).toBe("moderate");
    expect(volatilityCategory(0.08, 5)).toBe("elevated");
    expect(volatilityCategory(0.15, 5)).toBe("high");
    expect(volatilityCategory(0.01, 4)).toBeNull();
    expect(volatilityCategory(null, 8)).toBeNull();
  });
});
