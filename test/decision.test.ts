import { describe, expect, it } from "vitest";
import { memoText, sha256Hex, signedMessage, stableStringify } from "@/lib/decision";

describe("decision record hash", () => {
  it("canonicalises object key order", () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe(stableStringify({ a: { c: 3, d: 2 }, b: 1 }));
  });

  it("hashes the canonical text with SHA-256", async () => {
    const hash = await sha256Hex("abc");
    expect(hash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(memoText(hash)).toBe(`ExitLens ${hash}`);
    expect(signedMessage(hash)).toContain(hash);
  });
});
