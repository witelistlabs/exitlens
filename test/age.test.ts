import { describe, expect, it } from "vitest";
import { ageDays } from "@/lib/calc/age";

describe("pool age", () => {
  it("counts days from the pool timestamp", () => {
    const now = Date.parse("2026-01-11T00:00:00.000Z");
    expect(ageDays("2026-01-01T00:00:00.000Z", now)).toBeCloseTo(10);
    expect(ageDays(null, now)).toBeNull();
    expect(ageDays("not-a-date", now)).toBeNull();
  });
});
