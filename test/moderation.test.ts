import { describe, expect, it } from "vitest";
import { maskOffensive } from "@/lib/moderation";

// The test builds its inputs from the same encoded list, so slurs are not written out here.
const WORDS = atob("bmlnZ2VyLG5pZ2dhLGZhZ2dvdCxraWtlLGNoaW5rLHdldGJhY2sscmV0YXJkLHRyYW5ueQ==").split(",");

describe("token name masking", () => {
  it("masks the inner letters of each denylisted word and keeps the rest", () => {
    for (const word of WORDS) {
      const name = `${word[0].toUpperCase()}${word.slice(1)} Its Over`;
      const masked = maskOffensive(name);
      expect(masked).toBe(`${word[0].toUpperCase()}${"*".repeat(word.length - 2)}${word[word.length - 1]} Its Over`);
    }
  });

  it("catches upper case, embedded words and digit swaps", () => {
    const word = WORDS[1];
    expect(maskOffensive(`${word.toUpperCase()}COIN`)).toBe(`${word[0].toUpperCase()}${"*".repeat(word.length - 2)}${word[word.length - 1].toUpperCase()}COIN`);
    const swapped = word.replace("i", "1");
    expect(maskOffensive(`Big ${swapped}`)).toBe(`Big ${word[0]}${"*".repeat(word.length - 2)}${word[word.length - 1]}`);
  });

  it("leaves ordinary names alone", () => {
    for (const name of ["Bonk", "dogwifhat", "Raccoon", "Pakistan Coin", "Spicy", "wifquantum", "日本"]) {
      expect(maskOffensive(name)).toBe(name);
    }
    expect(maskOffensive(null)).toBeNull();
  });
});
