import { describe, expect, it } from "vitest";
import { maskOffensive } from "@/lib/moderation";

// Inputs are built from the same encoded lists, so slurs are not written out here.
const EMBEDDED = atob("bmlnZ2VyLG5pZ2dhLGZhZ2dvdCx3ZXRiYWNr").split(",");
const WHOLE = atob("a2lrZSxjaGluayxyZXRhcmQsdHJhbm55").split(",");
const cap = (word: string) => `${word[0].toUpperCase()}${word.slice(1)}`;
const masked = (word: string) => `${word[0]}${"*".repeat(word.length - 2)}${word[word.length - 1]}`;

describe("token name and symbol masking", () => {
  it("leaves ordinary words that contain a short entry unchanged", () => {
    for (const name of ["Kikeriki", "Skiker", "Chinkapin", "Retardant Labs", "Snigger", "Sniggers"]) {
      expect(maskOffensive(name)).toBe(name);
    }
  });

  it("leaves other ordinary names alone", () => {
    for (const name of ["Bonk", "dogwifhat", "Raccoon", "Pakistan Coin", "Spicy", "wifquantum", "Sniggering Cat", "日本", "BONK", "NIO"]) {
      expect(maskOffensive(name)).toBe(name);
    }
    expect(maskOffensive(null)).toBeNull();
  });

  it("masks embedded entries anywhere, keeping the first and last letter", () => {
    for (const word of EMBEDDED) {
      expect(maskOffensive(`${cap(word)} Its Over`)).toBe(`${cap(masked(word))} Its Over`);
      expect(maskOffensive(`${word.toUpperCase()}COIN`)).toBe(`${masked(word.toUpperCase())}COIN`);
    }
    const swapped = EMBEDDED[1].replace("i", "1");
    expect(maskOffensive(`Big ${swapped}`)).toBe(`Big ${masked(EMBEDDED[1])}`);
  });

  it("masks short entries as whole words, plurals and camel-case parts", () => {
    for (const word of WHOLE) {
      expect(maskOffensive(word)).toBe(masked(word));
      expect(maskOffensive(word.toUpperCase())).toBe(masked(word.toUpperCase()));
      expect(maskOffensive(`The ${cap(word)} Coin`)).toBe(`The ${cap(masked(word))} Coin`);
      expect(maskOffensive(`${word}s`)).toBe(`${masked(word)}s`);
      expect(maskOffensive(`${cap(word)}Coin`)).toBe(`${cap(masked(word))}Coin`);
      expect(maskOffensive(`${word}_420`)).toBe(`${masked(word)}_420`);
    }
  });

  it("works on symbols as well as names", () => {
    expect(maskOffensive(EMBEDDED[1].toUpperCase())).toBe(masked(EMBEDDED[1].toUpperCase()));
    expect(maskOffensive(`$${WHOLE[2].toUpperCase()}`)).toBe(`$${masked(WHOLE[2].toUpperCase())}`);
  });
});
