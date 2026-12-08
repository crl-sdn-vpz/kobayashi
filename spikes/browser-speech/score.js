// Word error rate, raw and normalized. Normalized WER ignores differences that keep the meaning:
// case, punctuation, hyphens, compounds split or joined (useEffect / use effect), digits against
// spoken numbers (1357 / one three five seven, 429 / four twenty nine) and spoken symbols (= / equals).

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const TEENS = [
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SYMBOLS = {
  "=": " equals ",
  "+": " plus ",
  "*": " times ",
  "/": " over ",
  "<": " less than ",
  ">": " greater than ",
};

const rawWords = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

// Spoken numbers become digit strings: "four twenty nine" -> "429", "one three five seven" -> "1357".
function numberWords(words) {
  const out = [];
  for (const w of words) {
    let digits = null;
    if (ONES.includes(w)) digits = String(ONES.indexOf(w));
    else if (TEENS.includes(w)) digits = String(10 + TEENS.indexOf(w));
    else if (TENS.includes(w) && w) digits = String(10 * TENS.indexOf(w));
    else if (/^\d+$/.test(w)) digits = w;
    if (digits === null) {
      out.push(w);
      continue;
    }
    const prev = out.at(-1);
    if (prev !== undefined && /^\d+$/.test(prev)) {
      // "twenty nine": add a unit to a round ten; otherwise keep concatenating digit groups.
      out[out.length - 1] =
        prev.endsWith("0") && prev.length >= 2 && digits.length === 1
          ? String(Number(prev) + Number(digits))
          : prev + digits;
    } else out.push(digits);
  }
  return out;
}

export function normalizedWords(text) {
  let t = text.toLowerCase().replace(/(\w)-(\w)/g, "$1$2");
  t = t.replace(/(\d)\s*-\s*(\d)/g, "$1 minus $2").replace(/ - /g, " minus ");
  for (const [symbol, word] of Object.entries(SYMBOLS)) t = t.replaceAll(symbol, word);
  return numberWords(rawWords(t));
}

function editDistance(r, h) {
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++)
    for (let j = 1; j <= h.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1),
      );
  return d[r.length][h.length];
}

// Joins adjacent hypothesis words that spell one reference word ("use effect" -> "useeffect"), and the reverse.
function alignCompounds(ref, hyp) {
  const refSet = new Set(ref);
  const joined = [];
  for (let i = 0; i < hyp.length; i++) {
    const pair = hyp[i] + (hyp[i + 1] ?? "");
    if (i + 1 < hyp.length && refSet.has(pair) && !refSet.has(hyp[i])) {
      joined.push(pair);
      i++;
    } else joined.push(hyp[i]);
  }
  return joined;
}

export function wer(ref, hyp) {
  const r = rawWords(ref);
  return r.length ? editDistance(r, rawWords(hyp)) / r.length : 0;
}

export function normalizedWer(ref, hyp) {
  let r = normalizedWords(ref);
  let h = normalizedWords(hyp);
  h = alignCompounds(r, h);
  r = alignCompounds(h, r);
  return r.length ? editDistance(r, h) / r.length : 0;
}
