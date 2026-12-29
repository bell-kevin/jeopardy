// Plays whole games without a screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, TOPICS } from '../site/questions/index.js';
import { choicesFor, nextLevel, offerTopics, pickQuestion, poolFor } from '../site/js/pick.js';
import { answerSolo, chooseTopic, continueSolo, countAsRight, fixScore, scoreTurn, showAnswer, soloHelp, standings, startSolo, startTeams, teamHelp, worth } from '../site/js/game.js';
import { bookOf } from '../site/js/refs.js';

const TOPIC_IDS = TOPICS.filter((topic) => !topic.off).map((topic) => topic.id);
const by = (id) => QUESTIONS.find((question) => question.id === id);
const mainPool = poolFor(QUESTIONS, { topics: TOPIC_IDS });

/** The same "random" numbers every time, so that a failure can be repeated. */
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function playSolo(knows, seed, settings = {}) {
  const context = { pool: mainPool, seen: {}, random: seeded(seed) };
  let game = startSolo({ count: 10, level: 2, answers: 'type', ...settings }, context);
  while (game.phase !== 'end') {
    const question = by(game.question);
    game = answerSolo(game, { right: knows(question) });
    game = continueSolo(game, context);
  }
  return game;
}

test('a game on your own asks ten different questions with ten different answers', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const game = playSolo((question) => question.level <= 3, seed);
    assert.equal(game.asked.length, 10);
    assert.equal(new Set(game.asked.map((one) => one.id)).size, 10);
    assert.equal(new Set(game.asked.map((one) => by(one.id).a)).size, 10);
  }
});

test('questions get harder for someone who knows them and easier for someone who doesn’t', () => {
  const average = (game) => game.asked.slice(-4).reduce((sum, one) => sum + by(one.id).level, 0) / 4;
  let strong = 0;
  let weak = 0;
  for (let seed = 1; seed <= 100; seed++) {
    strong += average(playSolo(() => true, seed));
    weak += average(playSolo(() => false, seed));
  }
  assert.ok(strong / 100 > 4.3, `strong players ended near level ${strong / 100}`);
  assert.ok(weak / 100 < 1.7, `new players ended near level ${weak / 100}`);
});

test('help keeps the level where it is', () => {
  assert.deepEqual(nextLevel({ level: 3, run: 1 }, { right: true }), { level: 4, run: 0 });
  assert.deepEqual(nextLevel({ level: 3, run: 1 }, { right: true, helped: true }), { level: 3, run: 0 });
  assert.deepEqual(nextLevel({ level: 1, run: 0 }, { right: false }), { level: 1, run: 0 });
  assert.deepEqual(nextLevel({ level: 2, run: 1 }, { right: true }, { max: 2 }), { level: 2, run: 0 });
});

test('a player can count a typed answer as right', () => {
  const context = { pool: mainPool, seen: {}, random: seeded(4) };
  let game = startSolo({ count: 3, level: 3, answers: 'type' }, context);
  game = answerSolo(game, { right: false });
  assert.equal(game.level, 2);
  game = countAsRight(game);
  assert.equal(game.level, 3);
  assert.equal(game.asked[0].right, true);
});

test('going over missed questions asks exactly those', () => {
  const pool = ['p01', 'n05', 'c05'].map(by);
  const context = { pool, seen: {}, random: seeded(1) };
  let game = startSolo({ count: 10, level: 2, answers: 'type', review: true }, context);
  const asked = [];
  while (game.phase !== 'end') {
    asked.push(game.question);
    game = continueSolo(answerSolo(game, { right: true }), context);
  }
  assert.deepEqual(asked, ['p01', 'n05', 'c05']);
});

test('choices hold the answer once, and numbers go in order', () => {
  for (const question of QUESTIONS) {
    const choices = choicesFor(question, seeded(7));
    assert.equal(choices.length, 4);
    assert.equal(choices.filter((one) => one === question.a).length, 1, question.id);
  }
  assert.deepEqual(choicesFor(by('t08')), ['200', '500', '2,000', '10,000']);
  assert.deepEqual(choicesFor(by('h04')), ['April 6, 1820', 'September 22, 1827', 'April 6, 1830', 'July 24, 1847']);
});

test('the right choice isn’t always in the same place', () => {
  const random = seeded(3);
  const places = [0, 0, 0, 0];
  for (let i = 0; i < 4000; i++) places[choicesFor(by('p01'), random).indexOf('Nephi')]++;
  for (const count of places) assert.ok(count > 850 && count < 1150, places.join());
});

test('a book filter keeps to those books and leaves Church history out', () => {
  const pool = poolFor(QUESTIONS, { topics: TOPIC_IDS, books: ['Mosiah'] });
  assert.ok(pool.length > 25);
  for (const question of pool) assert.equal(bookOf(question), 'Mosiah');
});

test('the Heartland topic only comes when it is turned on', () => {
  assert.ok(!mainPool.some((question) => question.topic === 'heartland'));
  assert.equal(poolFor(QUESTIONS, { topics: ['heartland'] }).length, 10);
});

test('new questions come before ones that were seen lately', () => {
  const seen = Object.fromEntries(mainPool.filter((question) => question.level === 3).slice(0, 30).map((question) => [question.id, 3]));
  const random = seeded(9);
  let repeats = 0;
  for (let i = 0; i < 300; i++) if (seen[pickQuestion(mainPool, { level: 3, seen, random }).id]) repeats++;
  assert.equal(repeats, 0);
});

function teamGame(who, rounds, seed) {
  const context = { pool: mainPool, seen: {}, random: seeded(seed) };
  const game = startTeams({ rounds, timer: 0, teams: who.map((one, i) => ({ name: `Team ${i + 1}`, who: one, color: i })) }, context);
  return { game, context };
}

test('a full game with three teams ends after every team has had every turn', () => {
  for (let seed = 1; seed <= 100; seed++) {
    let { game, context } = teamGame(['kids', 'mixed', 'adults'], 5, seed);
    const turns = [0, 0, 0];
    const topics = new Set();
    while (game.phase !== 'end') {
      assert.equal(game.offer.length, 3);
      turns[game.turn]++;
      const topic = game.offer[seed % 3];
      topics.add(topic);
      game = chooseTopic(game, topic, context);
      const question = by(game.question);
      assert.equal(question.topic, topic);
      if (game.turn === 0) {
        assert.ok(game.choices, 'kids always get choices');
        assert.ok(question.level <= 3, `${question.id} is level ${question.level}, too hard for kids`);
      }
      game = scoreTurn(showAnswer(game), seed % 2 ? [game.turn] : [], context);
    }
    assert.deepEqual(turns, [5, 5, 5]);
    assert.equal(new Set(game.log.map((one) => one.id)).size, 15);
    assert.ok(topics.size >= 4);
  }
});

test('points: full on your turn, half with help, half for writing it down, double in the last round', () => {
  let { game, context } = teamGame(['adults', 'adults'], 2, 5);
  game = chooseTopic(game, 'people', { ...context, pool: mainPool });
  assert.deepEqual([worth(game, 0), worth(game, 1)], [20, 10]);
  const helped = teamHelp(game, by(game.question), 'choices', context.random);
  assert.deepEqual([worth(helped, 0), worth(helped, 1)], [10, 10]);
  game = scoreTurn(showAnswer(game), [0, 1], context);
  assert.deepEqual(game.teams.map((team) => team.score), [20, 10]);
  game = scoreTurn(showAnswer(chooseTopic(game, game.offer[0], context)), [], context);
  assert.equal(game.round, 2);
  game = chooseTopic(game, game.offer[0], context);
  assert.deepEqual([worth(game, 0), worth(game, 1)], [40, 20]);
});

test('ties share first place, and a score can be fixed but never goes below zero', () => {
  let { game } = teamGame(['mixed', 'mixed', 'mixed'], 3, 1);
  game = fixScore(fixScore(game, 0, 30), 2, 30);
  assert.deepEqual(standings(game).map((team) => team.place), [1, 1, 3]);
  assert.equal(fixScore(game, 1, -10).teams[1].score, 0);
});

test('a small set of questions ends the game early instead of breaking it', () => {
  const pool = poolFor(QUESTIONS, { topics: ['heartland'] });
  const context = { pool, seen: {}, random: seeded(2) };
  let game = startTeams({ rounds: 8, timer: 0, teams: [{ name: 'A', who: 'mixed' }, { name: 'B', who: 'mixed' }] }, context);
  let turns = 0;
  while (game.phase !== 'end') {
    game = scoreTurn(showAnswer(chooseTopic(game, game.offer[0], context)), [0], context);
    turns++;
  }
  assert.equal(turns, 10);
});

test('a saved game can be picked up again', () => {
  const { game, context } = teamGame(['mixed', 'adults'], 4, 8);
  const asked = chooseTopic(game, game.offer[1], context);
  const back = JSON.parse(JSON.stringify(asked));
  assert.deepEqual(scoreTurn(showAnswer(back), [1], { pool: mainPool, random: seeded(1) }), scoreTurn(showAnswer(asked), [1], { pool: mainPool, random: seeded(1) }));
});

test('offered topics are all different', () => {
  for (let seed = 1; seed < 50; seed++) {
    const topics = offerTopics(mainPool, { level: 3, random: seeded(seed) });
    assert.equal(new Set(topics).size, 3);
  }
});
