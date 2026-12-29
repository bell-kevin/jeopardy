// Decides whether a typed answer is right.
//
// People answer in many ways: "Moroni" for Captain Moroni, "2nd Nephi 2" for 2 Nephi 2,
// "Zarahemna" for Zerahemnah. This accepts what a kind and careful teacher would accept,
// and never takes one real name for another: Emer is not Omer.

import { parseRef } from './refs.js';

const FILLER = /^(i think( it s| it is| it was)?|it s|it is|it was|was it|is it|who is|who was|what is|what was|maybe|probably|um+|uh+)\s+/;
const TITLES = /\b(the|a|an|captain|king|prophet|chief|judge|elder(?= [a-z]+ )|president|sir|saint|st|city|land|hill|mount|mt|river|water|waters|valley|sea|lake|state|book|temple|jail)\b/g;
const NUMBER_WORDS = {
  zero: 0, none: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Lower case, no accents, no punctuation, single spaces. */
export function normalize(text) {
  let out = String(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\bbrother's\b/g, 'brother')
    .replace(/'s\b/g, 's')
    .replace(/s'(?=\s|$)/g, 's')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  let before;
  do { before = out; out = out.replace(FILLER, ''); } while (out !== before);
  return out;
}

/** The part that matters: "the land of Jershon" becomes "jershon". */
function core(text) {
  const plain = normalize(text);
  const short = plain.replace(TITLES, ' ').replace(/^(\s*of\s+)+/, ' ').replace(/\s+/g, ' ').trim();
  return short || plain;
}

/** Edits needed to turn one word into another; swapping two neighbors counts once. */
export function distance(a, b) {
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

function typosAllowed(length) {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  if (length <= 10) return 2;
  return 3;
}

/** "two thousand and sixty" or "2,060" becomes 2060. Returns null for anything else. */
export function toNumber(text) {
  const words = normalize(text).replace(/\b(about|around|exactly|over|of them|years?|days?|stones?|plates?|men|people|souls)\b/g, ' ').trim().split(/\s+/).filter((w) => w && w !== 'and');
  if (!words.length) return null;
  let total = 0;
  let part = 0;
  for (const word of words) {
    if (/^\d+$/.test(word)) part += Number(word);
    else if (word in NUMBER_WORDS) part += NUMBER_WORDS[word];
    else if (word === 'hundred') part = (part || 1) * 100;
    else if (word === 'thousand') { total += (part || 1) * 1000; part = 0; }
    else return null;
  }
  return total + part;
}

/** "Apr 6 1830", "6 April 1830" and "4/6/1830" all become "1830-4-6". */
export function toDate(text) {
  const plain = String(text).toLowerCase();
  let match = plain.match(/^\D*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\D*$/);
  if (match) return `${match[3]}-${Number(match[1])}-${Number(match[2])}`;
  match = plain.match(/([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/) || plain.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\.?,?\s+(\d{4})/);
  if (!match) return null;
  const [word, day] = /^\d/.test(match[1]) ? [match[2], match[1]] : [match[1], match[2]];
  const month = MONTHS.findIndex((name) => name.startsWith(word.slice(0, 3)));
  return month < 0 ? null : `${match[3]}-${month + 1}-${Number(day)}`;
}

/** "Lemuel and Laman" and "Laman and Lemuel" are the same answer. */
function unordered(text) {
  return core(text).split(' ').filter((word) => word && word !== 'and').sort().join(' ');
}

/** Every name the game knows, so that a real name is never forgiven as a typo of another. */
export function buildLexicon(questions) {
  const names = new Set();
  for (const question of questions) {
    for (const name of [question.a, ...(question.also || []), ...question.wrong]) names.add(core(name));
  }
  return names;
}

const right = (how = 'exact') => ({ verdict: 'right', how });
const wrong = { verdict: 'wrong' };

function checkReference(question, typed) {
  const want = parseRef(question.a);
  let got = parseRef(typed);
  if (!got && want.book === 'D&C' && /^\s*\d+\s*$/.test(typed)) got = { book: 'D&C', chapter: Number(typed), verse: null };
  if (!got || got.book !== want.book) return wrong;
  if (want.chapter === null) return right();
  if (got.chapter === null) return { verdict: 'close', ask: `The book is right. Which ${want.book === 'D&C' ? 'section' : 'chapter'}?` };
  if (got.chapter !== want.chapter) return wrong;
  if (want.verse === null) return right();
  if (got.verse === null) return { verdict: 'close', ask: 'The chapter is right. Which verse?' };
  return got.verse === want.verse ? right() : wrong;
}

/**
 * @returns {{verdict: 'right'|'close'|'wrong', how?: string, ask?: string}}
 *   "close" means that the player should say a little more; it never costs anything.
 */
export function checkAnswer(question, typed, lexicon = new Set()) {
  const said = normalize(typed);
  if (!said) return { verdict: 'close', ask: 'Type an answer, or show the choices.' };

  const reference = parseRef(question.a);
  if (reference && question.wrong.every((other) => parseRef(other))) return checkReference(question, typed);

  const date = toDate(question.a);
  if (date) {
    const got = toDate(typed);
    if (got) return got === date ? right() : wrong;
    return /\d{4}/.test(typed) ? { verdict: 'close', ask: 'Give the month, the day and the year.' } : wrong;
  }

  const number = toNumber(question.a);
  if (number !== null) {
    const got = toNumber(typed);
    return got !== null && [question.a, ...(question.also || [])].some((one) => toNumber(one) === got) ? right() : wrong;
  }

  const accepted = [question.a, ...(question.also || [])];
  const saidCore = core(typed);
  for (const answer of accepted) {
    if (said === normalize(answer) || saidCore === core(answer)) return right();
    if (/\band\b/.test(answer) && unordered(typed) === unordered(answer)) return right();
  }

  if (question.ask && question.ask[saidCore]) return { verdict: 'close', ask: question.ask[saidCore] };

  // A real name that isn't the answer is a wrong answer, not a spelling mistake.
  const others = question.wrong.map(core);
  if (lexicon.has(saidCore) || others.includes(saidCore)) return wrong;

  const squash = (text) => text.replace(/\s+/g, '');
  const target = squash(saidCore);
  const best = Math.min(...accepted.map((answer) => distance(target, squash(core(answer))) - typosAllowed(squash(core(answer)).length)));
  const nearest = Math.min(...accepted.map((answer) => distance(target, squash(core(answer)))));
  const nearestWrong = Math.min(...others.map((other) => distance(target, squash(other))));
  if (best <= 0 && nearest < nearestWrong) return right('spelling');

  // "Ammon, the son of Mosiah" for "Ammon", as long as no other answer is named too.
  if (!/\bor\b/.test(said)) {
    const words = ` ${saidCore} `;
    const holds = accepted.some((answer) => core(answer).length > 2 && words.includes(` ${core(answer)} `));
    const mentionsOther = others.some((other) => words.includes(` ${other} `));
    const relation = words.match(/ (son|daughter|father|brother|sister|mother|servant|wife) of /) || words.match(/ \w+s (son|daughter|father|brother|sister|mother|servant|wife) /);
    const relationFirst = relation && accepted.every((answer) => words.indexOf(` ${core(answer)} `) !== 0);
    if (holds && !mentionsOther && !relationFirst) return right();
  }
  return wrong;
}
