/**
 * Turns a raw transcript (English, Hinglish or Devanagari) into one lowercase
 * Latin form the rules can read. The original transcript is never changed.
 */

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Devanagari words the rules care about, mapped to the Latin forms they match. Longest first. */
const HINDI_WORDS: [string, string][] = [
  ["परसों", "parso"],
  ["परसो", "parso"],
  ["आज", "aaj"],
  ["कल", "kal"],
  ["सुबह", "subah"],
  ["सवेरे", "subah"],
  ["दोपहर", "dopahar"],
  ["शाम", "shaam"],
  ["रात", "raat"],
  ["बजकर", "bajkar"],
  ["बजे", "baje"],
  ["बज", "baje"],
  ["साढ़े", "saadhe"],
  ["साढे", "saadhe"],
  ["सेकंड", "second"],
  ["सेकेंड", "second"],
  ["मिनट", "minute"],
  ["घंटे", "ghante"],
  ["घंटा", "ghanta"],
  ["बाद", "baad"],
  ["में", "mein"],
  ["को", "ko"],
  ["याद", "yaad"],
  ["दिलाओ", "dilao"],
  ["दिलाना", "dilao"],
  ["दिला", "dilao"],
  ["पापा", "papa"],
  ["पिताजी", "pitaji"],
  ["डैड", "dad"],
  ["मम्मी", "mummy"],
  ["माँ", "maa"],
  ["मां", "maa"],
  ["सोमवार", "somvar"],
  ["मंगलवार", "mangalvar"],
  ["बुधवार", "budhvar"],
  ["गुरुवार", "guruvar"],
  ["शुक्रवार", "shukravar"],
  ["शनिवार", "shanivar"],
  ["रविवार", "ravivar"],
  ["एक", "ek"],
  ["दो", "do"],
  ["तीन", "teen"],
  ["चार", "char"],
  ["पांच", "paanch"],
  ["पाँच", "paanch"],
  ["छह", "chhe"],
  ["सात", "saat"],
  ["आठ", "aath"],
  ["नौ", "nau"],
  ["दस", "das"],
];

export function normalise(input: string): string {
  let s = input;
  // Devanagari numerals to ASCII.
  s = s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  for (const [dev, latin] of HINDI_WORDS) {
    s = s.split(dev).join(` ${latin} `);
  }
  s = s.toLowerCase();
  // a.m. / p.m. / o'clock variants
  s = s.replace(/\ba\.?\s?m\b\.?/g, " am ").replace(/\bp\.?\s?m\b\.?/g, " pm ");
  s = s.replace(/\bo'?\s?clock\b/g, " oclock ");
  // Keep ":" and "." inside times (9:45, 9.45); everything else that is not a letter or digit becomes a space.
  s = s.replace(/(\d)[.:](\d)/g, "$1:$2");
  s = s.replace(/[^\p{L}\p{M}\p{N}:\s]/gu, " "); // \p{M} keeps Devanagari vowel signs
  return s.replace(/\s+/g, " ").trim();
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  "forty five": 45,
  fifty: 50,
  sixty: 60,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  che: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
};

/** "2", "two", "do" -> number; otherwise null. */
export function toNumber(word: string): number | null {
  if (/^\d+$/.test(word)) return Number(word);
  return word in NUMBER_WORDS ? NUMBER_WORDS[word] : null;
}

export const NUMBER_PATTERN = `(?:\\d+|${Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join("|")})`;
