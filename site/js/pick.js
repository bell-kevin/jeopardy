// Chooses the next question: right topic, right level, not seen lately, never the same answer twice in a game.

import { normalize, toDate, toNumber } from './answers.js';
import { BOOK_NAMES, bookOf } from './refs.js';

export const LEVEL_NAMES = ['', 'Starter', 'Easy', 'Medium', 'Hard', 'Expert'];

/** Who is on a team decides where its questions start and how far they can go. */
export const WHO = {
  kids: { name: 'Kids', start: 1, min: 1, max: 2, about: 'Easy questions, always with choices' },
  mixed: { name: 'Mixed', start: 2, min: 1, max: 4, about: 'Starts easy and gets harder' },
  adults: { name: 'Adults', start: 3, min: 2, max: 5, about: 'Starts in the middle and gets hard' },
};

/** The questions that fit the chosen topics and books. No books chosen means all of them. */
export function poolFor(questions, { topics, books = [] }) {
  const wantAll = books.length === 0 || books.length === BOOK_NAMES.length;
  return questions.filter((question) => topics.includes(question.topic)
    && (wantAll || (question.topic !== 'history' && books.includes(bookOf(question)))));
}

/**
 * @param {object[]} pool
 * @param {{level: number, used?: string[], seen?: object, topic?: string, random?: () => number}} options
 */
export function pickQuestion(pool, { level, used = [], seen = {}, topic = null, random = Math.random }) {
  const usedIds = new Set(used);
  const usedQuestions = pool.filter((question) => usedIds.has(question.id));
  const answers = new Set(usedQuestions.map((question) => normalize(question.a)));
  const verses = new Set(usedQuestions.map((question) => question.ref).filter(Boolean));

  const open = pool.filter((question) => !usedIds.has(question.id) && (!topic || question.topic === topic));
  const fresh = open.filter((question) => !answers.has(normalize(question.a)) && !verses.has(question.ref));
  const from = fresh.length ? fresh : open;

  let best = null;
  let bestCost = Infinity;
  for (const question of from) {
    const cost = Math.abs(question.level - level) * 3 + Math.min(seen[question.id] || 0, 4) * 2 + random() * 2.5;
    if (cost < bestCost) [best, bestCost] = [question, cost];
  }
  return best;
}

/** Two right in a row without help moves up a level, a miss moves down one. */
export function nextLevel({ level, run = 0 }, { right, helped = false }, { min = 1, max = 5 } = {}) {
  if (!right) return { level: Math.max(min, level - 1), run: 0 };
  if (helped) return { level, run: 0 };
  if (run + 1 >= 2) return { level: Math.min(max, level + 1), run: 0 };
  return { level, run: run + 1 };
}

export function shuffle(items, random = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The right answer and three wrong ones. Numbers and dates go in order, since that is how people read them. */
export function choicesFor(question, random = Math.random) {
  const all = [question.a, ...question.wrong];
  const numbers = all.map(toNumber);
  if (numbers.every((one) => one !== null)) return all.sort((a, b) => toNumber(a) - toNumber(b));
  if (all.every((one) => toDate(one))) return all.sort((a, b) => Date.parse(a) - Date.parse(b));
  return shuffle(all, random);
}

/** Three topics to choose from, each with a question near this level that hasn't been used. */
export function offerTopics(pool, { level, used = [], last = [], random = Math.random }) {
  const usedIds = new Set(used);
  const open = pool.filter((question) => !usedIds.has(question.id));
  const topics = [...new Set(open.map((question) => question.topic))];
  const near = topics.filter((topic) => open.some((question) => question.topic === topic && Math.abs(question.level - level) <= 1));
  const ranked = shuffle(topics, random).sort((a, b) => rank(a) - rank(b));
  function rank(topic) {
    return (near.includes(topic) ? 0 : 2) + (last.includes(topic) ? 1 : 0);
  }
  return ranked.slice(0, 3);
}
