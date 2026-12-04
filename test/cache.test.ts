import { describe, expect, it } from "vitest";
import { cached } from "@/lib/cache";

describe("server cache", () => {
  it("shares one request between overlapping identical calls", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return calls;
    };
    const [a, b] = await Promise.all([cached("overlap", 1_000, load), cached("overlap", 1_000, load)]);
    expect(a).toBe(1);
    expect(b).toBe(1);
    expect(calls).toBe(1);
  });

  it("does not cache a failure", async () => {
    let calls = 0;
    const fail = async () => {
      calls += 1;
      throw new Error("rate limited");
    };
    await expect(cached("failure", 1_000, fail)).rejects.toThrow("rate limited");
    await expect(cached("failure", 1_000, fail)).rejects.toThrow("rate limited");
    expect(calls).toBe(2);
  });
});
