/**
 * A small denylist for token names shown in lists. The words are base64 encoded so the
 * source does not display them. Matching ignores case and common digit swaps, such as 1 for i.
 */
const ENCODED_DENYLIST = "bmlnZ2VyLG5pZ2dhLGZhZ2dvdCxraWtlLGNoaW5rLHdldGJhY2sscmV0YXJkLHRyYW5ueQ==";

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "$": "s", "!": "i" };

let cached: string[] | null = null;

function denylist(): string[] {
  if (!cached) cached = atob(ENCODED_DENYLIST).split(",").filter(Boolean);
  return cached;
}

function normalise(text: string): string {
  // One UTF-16 unit in, one out, so match positions line up with the original text.
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const unit = text[i];
    const lower = unit.toLowerCase();
    const single = lower.length === 1 ? lower : unit;
    out += LEET[single] ?? single;
  }
  return out;
}

function maskWord(word: string): string {
  if (word.length <= 2) return "*".repeat(word.length);
  return `${word[0]}${"*".repeat(word.length - 2)}${word[word.length - 1]}`;
}

/** Replaces the inner letters of any denylisted word with asterisks. Other text is unchanged. */
export function maskOffensive(text: string | null | undefined): string | null {
  if (text == null) return null;
  return maskWith(text, normalise(text));
}

function maskWith(original: string, haystack: string): string {
  const flags = new Array<boolean>(original.length).fill(false);
  for (const word of denylist()) {
    let from = 0;
    for (;;) {
      const at = haystack.indexOf(word, from);
      if (at < 0) break;
      for (let i = at; i < at + word.length; i += 1) flags[i] = true;
      from = at + 1;
    }
  }
  if (!flags.includes(true)) return original;
  let out = "";
  let i = 0;
  while (i < original.length) {
    if (!flags[i]) {
      out += original[i];
      i += 1;
      continue;
    }
    let j = i;
    while (j < original.length && flags[j]) j += 1;
    out += maskWord(original.slice(i, j));
    i = j;
  }
  return out;
}
