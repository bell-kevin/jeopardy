// Every question has to be sound before it can reach the site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUESTIONS, TOPICS } from '../site/questions/index.js';
import { bookOf, linkFor, parseRef } from '../site/js/refs.js';
import { buildLexicon, checkAnswer, normalize } from '../site/js/answers.js';

const VERSES = JSON.parse(readFileSync(new URL('./verses-1840.json', import.meta.url), 'utf8'));
const lexicon = buildLexicon(QUESTIONS);
const flat = (text) => text.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
const quoteOf = (question) => (question.passage ? question.passage.replace('____', question.a) : question.quote);
const each = (check) => { for (const question of QUESTIONS) check(question, `${question.id}: ${question.q}`); };

test('ids are unique', () => {
  assert.equal(new Set(QUESTIONS.map((question) => question.id)).size, QUESTIONS.length);
});

test('every question has a level, an answer, three wrong choices, a note and a source', () => {
  each((question, name) => {
    assert.ok([1, 2, 3, 4, 5].includes(question.level), name);
    assert.ok(question.a && question.note, name);
    assert.equal(question.wrong.length, 3, name);
    assert.equal(new Set([question.a, ...question.wrong].map(normalize)).size, 4, `${name} has the same choice twice`);
    assert.ok(question.ref || question.source, `${name} has no source`);
    if (question.source) assert.match(question.source.url, /^https:\/\//, name);
  });
});

test('every quote is in the verse it names, word for word as in the 1840 edition', () => {
  each((question, name) => {
    if (!question.ref || !bookOf(question) || question.topic === 'heartland') return;
    const ref = parseRef(question.ref);
    const verse = VERSES[`${ref.book} ${ref.chapter}:${ref.verse}`];
    assert.ok(verse, `${name}: ${question.ref} is missing from verses-1840.json`);
    assert.ok(quoteOf(question), `${name} has no quote`);
    assert.ok(flat(verse).includes(flat(quoteOf(question))), `${name}: the quote isn't in ${question.ref}`);
  });
});

test('every scripture reference makes a link to the Church’s site', () => {
  each((question, name) => {
    if (question.ref) assert.match(linkFor(question.ref) || '', /^https:\/\/www\.churchofjesuschrist\.org\/study\/scriptures\/[a-z0-9/-]+\?lang=eng/, name);
  });
});

test('the question doesn’t give its answer away', () => {
  each((question, name) => {
    if (['finish', 'said'].includes(question.topic)) {
      assert.ok(question.topic === 'said' || question.passage.split('____').length === 2, name);
      return;
    }
    assert.ok(!` ${normalize(question.q)} `.includes(` ${normalize(question.a)} `), name);
  });
});

test('every right answer counts and no wrong choice does', () => {
  each((question, name) => {
    for (const answer of [question.a, ...(question.also || [])]) {
      assert.equal(checkAnswer(question, answer, lexicon).verdict, 'right', `${name}: “${answer}” should count`);
    }
    for (const answer of question.wrong) {
      assert.notEqual(checkAnswer(question, answer, lexicon).verdict, 'right', `${name}: “${answer}” should not count`);
    }
  });
});

test('no answer to another question on the same topic is taken for this one by a typo', () => {
  for (const topic of TOPICS) {
    const names = new Map(topic.questions.flatMap((one) => [one.a, ...one.wrong].map((name) => [normalize(name), name])));
    for (const question of topic.questions) {
      for (const name of names.values()) {
        const result = checkAnswer(question, name, lexicon);
        if (result.verdict === 'right') assert.notEqual(result.how, 'spelling', `${question.id}: “${name}” passed as a misspelling of “${question.a}”`);
      }
    }
  }
});

test('the text has no long dashes and no straight quotes', () => {
  each((question, name) => {
    const text = [question.q, question.note, question.a, ...question.wrong].join(' ');
    assert.ok(!/[—"']/.test(text), name);
  });
});

test('there are enough questions at every level', () => {
  const main = QUESTIONS.filter((question) => question.topic !== 'heartland');
  for (const level of [1, 2, 3, 4, 5]) assert.ok(main.filter((question) => question.level === level).length >= 30, `level ${level}`);
  assert.equal(TOPICS.filter((topic) => topic.off).map((topic) => topic.id).join(), 'heartland');
});
