/**
 * A small denylist for token names and symbols shown in lists and headers. The words are
 * base64 encoded so the source does not display them. Matching ignores case and common
 * digit swaps, such as 1 for i. Mints are never passed through this.
 */

/** Entries that cannot occur inside an ordinary English word, so they match anywhere. */
const ENCODED_EMBEDDED = "bmlnZ2VyLG5pZ2dhLGZhZ2dvdCx3ZXRiYWNr";

/**
 * Short or ambiguous entries that sit inside ordinary words (Kikeriki, Chinkapin, Retardant).
 * They only match as a whole word (plain, plus s, es or ed, or y to ies), or a camel-case part
 * such as the first word of FooCoin.
 */
const ENCODED_WHOLE_WORD = "a2lrZSxjaGluayxyZXRhcmQsdHJhbm55";

/** Ordinary words that contain an embedded entry. A match inside one of these is left alone. */
const ALLOWLIST = ["snigger"];

const WORD_SUFFIXES = ["", "s", "es", "ed"];

/** Whole-word forms of an entry: the word, its simple suffixes, and the y to ies plural. */
function wholeWordForms(word: string): { form: string; maskLength: number }[] {
  const forms = WORD_SUFFIXES.map((tail) => ({ form: `${word}${tail}`, maskLength: word.length }));
  if (word.endsWith("y")) {
    const plural = `${word.slice(0, -1)}ies`;
    forms.push({ form: plural, maskLength: plural.length });
  }
  return forms;
}

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "$": "s", "!": "i" };

let lists: { embedded: string[]; whole: string[] } | null = null;

function denylists() {
  if (!lists) {
    lists = {
      embedded: atob(ENCODED_EMBEDDED).split(",").filter(Boolean),
      whole: atob(ENCODED_WHOLE_WORD).split(",").filter(Boolean),
    };
  }
  return lists;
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

const LETTER = /\p{L}/u;
const isLetter = (char: string | undefined) => char != null && LETTER.test(char);
const isUpper = (char: string | undefined) => char != null && char !== char.toLowerCase() && char === char.toUpperCase();
const isLower = (char: string | undefined) => char != null && char !== char.toUpperCase() && char === char.toLowerCase();

/** A word boundary in the original text: a non-letter, the text edge, or a camel-case step. */
function startsWord(original: string, at: number): boolean {
  if (at === 0 || !isLetter(original[at - 1])) return true;
  return isLower(original[at - 1]) && isUpper(original[at]);
}

function endsWord(original: string, end: number): boolean {
  if (end >= original.length || !isLetter(original[end])) return true;
  return isLower(original[end - 1]) && isUpper(original[end]);
}

function occurrences(haystack: string, needle: string): number[] {
  const found: number[] = [];
  for (let from = 0; ; ) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return found;
    found.push(at);
    from = at + 1;
  }
}

function maskWord(word: string): string {
  if (word.length <= 2) return "*".repeat(word.length);
  return `${word[0]}${"*".repeat(word.length - 2)}${word[word.length - 1]}`;
}

/** Replaces the inner letters of any denylisted word with asterisks. Other text is unchanged. */
export function maskOffensive(text: string | null | undefined): string | null {
  if (text == null) return null;
  const haystack = normalise(text);
  const flags = new Array<boolean>(text.length).fill(false);
  const allowed = ALLOWLIST.flatMap((word) => occurrences(haystack, word).map((at) => [at, at + word.length] as const));
  const { embedded, whole } = denylists();

  for (const word of embedded) {
    for (const at of occurrences(haystack, word)) {
      const end = at + word.length;
      if (allowed.some(([from, to]) => from <= at && end <= to)) continue;
      for (let i = at; i < end; i += 1) flags[i] = true;
    }
  }
  for (const word of whole) {
    for (const { form, maskLength } of wholeWordForms(word)) {
      for (const at of occurrences(haystack, form)) {
        if (!startsWord(text, at) || !endsWord(text, at + form.length)) continue;
        for (let i = at; i < at + maskLength; i += 1) flags[i] = true;
      }
    }
  }

  if (!flags.includes(true)) return text;
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (!flags[i]) {
      out += text[i];
      i += 1;
      continue;
    }
    let j = i;
    while (j < text.length && flags[j]) j += 1;
    out += maskWord(text.slice(i, j));
    i = j;
  }
  return out;
}
