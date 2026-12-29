// Plays whole games between several devices in one place, over lines that a test can cut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, TOPICS } from '../site/questions/index.js';
import { poolFor } from '../site/js/pick.js';
import { GuestSession } from '../site/js/online/guest.js';
import { DEAD, GRACE, HostSession, QUIET } from '../site/js/online/host.js';
import { cleanName, isCode, joinLink, newCode, newToken, readCode, readFromHost, readFromPlayer } from '../site/js/online/messages.js';
import { MOST_PLAYERS, join, newRoom, start, viewFor } from '../site/js/online/room.js';
import { keysFor, lock, unlock } from '../site/js/online/board.js';

const byId = (id) => QUESTIONS.find((question) => question.id === id);
const TOPIC_IDS = TOPICS.filter((topic) => !topic.off).map((topic) => topic.id);
const SETTINGS = { rounds: 5, answers: 'type', timer: 0, topics: TOPIC_IDS, books: [] };

/** A table with a host and some phones, and a clock that the test moves. */
function table({ settings = {}, plays = false, pace = 1 } = {}) {
  let now = 1_000_000;
  const world = { guests: [], wires: [], dealt: [] };
  const events = { now: () => now, changed() {}, byId, dealt: (ids) => world.dealt.push(...ids), context: (chosen) => ({ pool: poolFor(QUESTIONS, chosen), seen: {} }) };
  const runs = (room) => { world.host = new HostSession(room, events); };
  runs(newRoom({ code: 'ABCDE', secret: 'the host itself', settings: { ...SETTINGS, ...settings } }));
  if (plays) world.host.seat({ name: 'Kevin', who: 'adults' });

  world.wire = (guest, speed = pace) => {
    const wire = { up: true };
    const copy = (value) => JSON.parse(JSON.stringify(value));
    const close = () => { if (!wire.up) return; wire.up = false; world.host.drop(wire.a); guest.session.drop(wire.b); };
    wire.a = { pace: speed, close, send: (message) => { if (wire.up && !wire.dead) guest.session.receive(wire.b, copy(message)); } };
    wire.b = { pace: speed, close, send: (message) => { if (wire.up && !wire.dead) world.host.receive(wire.a, copy(message)); } };
    world.wires.push(wire);
    guest.wire = wire;
    world.host.open(wire.a);
    guest.session.open(wire.b);
    return wire;
  };
  world.phone = (name, who = 'mixed', token = newToken()) => {
    const guest = { name, token, ended: null };
    guest.wake = (seat = { code: 'ABCDE', token, name, who }) => { guest.session = new GuestSession(seat, { now: () => now, changed() {}, ended: (why) => { guest.ended = why; } }); };
    guest.wake();
    world.guests.push(guest);
    world.wire(guest);
    return guest;
  };
  /** Lets the time go by, a second at a time. */
  world.wait = (seconds, { asleep = [] } = {}) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      if (!asleep.includes(world.host)) world.host.tick();
      for (const guest of world.guests) if (!asleep.includes(guest)) guest.session.tick();
    }
  };
  world.reload = () => { const { room } = world.host; const kept = JSON.parse(JSON.stringify(room)); world.wires.forEach((wire) => { wire.dead = true; }); runs(kept); };
  world.score = (name) => { const view = world.host.view(null); return view.players.find((player) => player.name === name)?.score; };
  return world;
}

const answers = (guest, right = true) => guest.session.answer({ right, said: right ? guest.session.view.question.a : 'something else', how: 'exact' });

test('codes are easy to read out, and are found however they are typed', () => {
  for (let i = 0; i < 200; i++) assert.ok(isCode(newCode()));
  assert.equal(readCode(' ab-cd e '), 'ABCDE');
  assert.equal(readCode('https://bell-kevin.github.io/search-diligently/?join=ABCDE#/'), 'ABCDE');
  assert.equal(readCode('ABCD'), null);
  assert.equal(readCode('ABCDEF'), null);
  assert.equal(readCode('ABCD0'), null, 'a zero is never in a code');
  assert.equal(joinLink('ABCDE', 'https://bell-kevin.github.io/search-diligently/?x=1#/host'), 'https://bell-kevin.github.io/search-diligently/?join=ABCDE');
  assert.equal(readCode(joinLink('ABCDE', 'http://localhost/')), 'ABCDE');
});

test('strange messages are left alone', () => {
  for (const raw of [null, 5, 'hello', [], {}, { t: 'hello' }, { t: 'hello', token: 'short' }, { t: 'constructor' }]) {
    assert.equal(readFromPlayer(raw), null);
    assert.equal(readFromHost(raw), null);
  }
  const hello = readFromPlayer({ t: 'hello', v: 1, token: 'x'.repeat(500), name: `  A\u0000very   long${' name'.repeat(40)}`, who: '__proto__' });
  assert.equal(hello.who, 'mixed');
  assert.ok(hello.name.length <= 16 && !/[\u0000]|\s\s/.test(hello.name));
  assert.equal(cleanName('👨‍👩‍👧 The Bells'), '👨‍👩‍👧 The Bells'.replace(/\u200d/g, ' '));
  const view = { t: 'view', v: 1, me: {}, players: [], phase: 'ask' };
  assert.equal(readFromHost(view), null);
  const question = { q: 'What?', a: 'That', wrong: [], source: { url: 'https://www.churchofjesuschrist.org/' } };
  assert.ok(readFromHost({ ...view, question }));
  assert.equal(readFromHost({ ...view, question: { ...question, source: { url: 'javascript:alert(1)' } } }), null);
});

test('a whole game with a shared screen and four phones at three levels', () => {
  const game = table();
  const [ann, bo, cass, dan] = [game.phone('Ann', 'kids'), game.phone('Bo'), game.phone('Cass', 'adults'), game.phone('Dan')];
  assert.equal(ann.session.view.phase, 'lobby');
  assert.deepEqual(ann.session.view.players.map((player) => player.name), ['Ann', 'Bo', 'Cass', 'Dan']);
  game.host.start();
  const asked = [];
  for (let round = 1; round <= 5; round++) {
    for (const guest of game.guests) {
      const { view } = guest.session;
      assert.equal(view.phase, 'ask');
      assert.equal(view.round, round);
      assert.ok(view.question.q && view.choices.includes(view.question.a));
    }
    assert.equal(ann.session.view.pick, true, 'kids always get choices');
    if (round === 1) {
      assert.equal(bo.session.view.question.id, dan.session.view.question.id, 'the same level gets the same question');
      assert.ok(ann.session.view.question.level < cass.session.view.question.level);
      assert.ok(cass.session.view.question.level >= 2);
    }
    assert.equal(new Set(game.guests.map((guest) => guest.session.view.question.topic)).size, 1, 'one topic a round');
    asked.push(...new Set(game.guests.map((guest) => guest.session.view.question.id)));
    answers(ann);
    answers(bo, false);
    assert.equal(bo.session.view.phase, 'ask');
    assert.ok(!('groups' in bo.session.view), 'nobody sees who was right until the round is over');
    cass.session.help('choices');
    answers(cass);
    assert.deepEqual(game.host.view(null).waiting, [dan.session.view.me.id]);
    answers(dan);
    assert.equal(ann.session.view.phase, 'scores', 'the round ends with the last answer');
    const points = round === 5 ? 40 : 20;
    assert.deepEqual(ann.session.view.players.map((player) => player.plus), [points, 0, points / 2, points]);
    if (round < 3) game.host.next();
    else {
      ann.session.ready();
      bo.session.ready();
      cass.session.ready();
      assert.equal(ann.session.view.phase, 'scores');
      dan.session.ready();
    }
  }
  assert.equal(ann.session.view.phase, 'end');
  assert.deepEqual(['Ann', 'Bo', 'Cass', 'Dan'].map(game.score), [120, 0, 60, 120]);
  assert.equal(new Set(asked).size, asked.length, 'no question came twice');
  assert.deepEqual(game.dealt, asked.sort((a, b) => game.dealt.indexOf(a) - game.dealt.indexOf(b)));
  assert.equal(bo.session.view.log.length, 5);
  assert.ok(bo.session.view.log.every((one) => !one.right));
  // Bo has gone down a level and Dan up, so a second game suits them better.
  game.host.start();
  assert.deepEqual(['Ann', 'Bo', 'Cass', 'Dan'].map(game.score), [0, 0, 0, 0]);
  assert.ok(!asked.includes(ann.session.view.question.id), 'a new game brings new questions');
});

test('the host can play too, and decides when the next round starts', () => {
  const game = table({ plays: true });
  const ann = game.phone('Ann');
  game.host.start();
  const me = game.host.room.players[0];
  assert.equal(game.host.view(me.id).me.name, 'Kevin');
  answers(ann);
  assert.equal(ann.session.view.phase, 'ask');
  game.host.act(me.id, { t: 'answer', deal: 1, right: true, helped: false, said: 'x', how: 'exact' });
  assert.equal(ann.session.view.phase, 'scores');
  ann.session.ready();
  game.wait(60);
  assert.equal(ann.session.view.phase, 'scores');
  game.host.next();
  assert.equal(ann.session.view.phase, 'ask');
});

for (const pace of [1, 2.5]) {
  const way = pace === 1 ? 'the direct way' : 'the backup';
  test(`a phone that dies in the middle of a round comes back with its place and score (${way})`, () => {
    const game = table({ pace });
    const [ann, bo] = [game.phone('Ann'), game.phone('Bo')];
    game.wait(3);
    game.host.start();
    game.wait(3);
    [ann, bo].forEach((guest) => answers(guest));
    game.wait(3);
    game.host.next();
    game.wait(3);
    assert.equal(bo.session.view.round, 2);
    // Bo's phone goes dark. Nobody is told.
    bo.wire.dead = true;
    answers(ann);
    game.wait(3, { asleep: [bo] });
    assert.equal(ann.session.view.phase, 'ask', 'the round waits a little');
    game.wait(Math.ceil((QUIET * pace + GRACE) / 1000) + 2, { asleep: [bo] });
    assert.equal(ann.session.view.phase, 'scores', '... and then goes on');
    assert.equal(ann.session.view.players[1].here, false);
    game.host.next();
    game.wait(3, { asleep: [bo] });
    // It is picked up again and connects afresh.
    game.wire(bo);
    game.wait(3);
    assert.equal(bo.session.view.round, 3);
    assert.equal(bo.session.view.players.find((player) => player.name === 'Bo').score, 20);
    assert.equal(game.host.room.players.length, 2);
    answers(ann);
    answers(bo);
    game.wait(3);
    assert.equal(ann.session.view.phase, 'scores');
    assert.equal(game.score('Bo'), 40);
  });
}

test('an answer sent into a dead line goes out again', () => {
  const game = table();
  const [ann, bo] = [game.phone('Ann'), game.phone('Bo')];
  game.host.start();
  bo.wire.dead = true;
  answers(bo);
  assert.equal(bo.session.result.right, true, 'Bo sees it at once');
  assert.equal(game.host.room.players[1].result, null);
  game.wait(4);
  game.wire(bo);
  game.wait(4);
  assert.equal(game.host.room.players[1].result.right, true);
  answers(ann);
  assert.equal(bo.session.view.phase, 'scores');
});

test('messages that get lost on the way do no harm', () => {
  const game = table({ pace: 2.5 });
  const guests = [game.phone('Ann'), game.phone('Bo', 'kids'), game.phone('Cass', 'adults')];
  // About one message in three disappears.
  let seed = 7;
  const lost = () => { seed = (seed * 48271) % 2147483647; return seed % 3 === 0; };
  for (const wire of game.wires) for (const end of ['a', 'b']) { const { send } = wire[end]; wire[end].send = (message) => { if (!lost()) send(message); }; }
  game.wait(5);
  game.host.start();
  for (let round = 1; round <= 5; round++) {
    game.wait(40);
    for (const guest of guests) {
      assert.equal(guest.session.view.round, round, `round ${round}`);
      answers(guest);
    }
    game.wait(40);
    for (const guest of guests) assert.equal(guest.session.view.phase, 'scores');
    game.host.next();
  }
  game.wait(40);
  for (const guest of guests) assert.equal(guest.session.view.phase, 'end');
  assert.equal(game.score('Ann'), 120);
});

test('the host’s page is closed and opened again', () => {
  const game = table({ plays: true });
  const [ann, bo] = [game.phone('Ann'), game.phone('Bo')];
  game.host.start();
  game.host.act(1, { t: 'answer', deal: 1, right: true, helped: false, said: 'x', how: 'exact' });
  answers(ann);
  game.reload();
  game.wait(3);
  answers(bo);
  for (const guest of [ann, bo]) game.wire(guest);
  game.wait(4);
  assert.equal(ann.session.view.phase, 'scores');
  assert.deepEqual(['Kevin', 'Ann', 'Bo'].map(game.score), [20, 20, 20]);
});

test('a phone that loads its page again gets back what it had', () => {
  const game = table();
  const [ann, bo] = [game.phone('Ann'), game.phone('Bo')];
  game.host.start();
  bo.session.help('where');
  const seat = JSON.parse(JSON.stringify({ ...bo.session.seat, view: bo.session.view, mine: bo.session.mine }));
  bo.wire.dead = true;
  bo.wake(seat);
  assert.equal(bo.session.view.question.id, game.host.room.groups[game.host.room.players[1].group].id);
  game.wire(bo);
  answers(bo);
  answers(ann);
  assert.equal(game.score('Bo'), 10, 'the help still counts');
});

test('two ways at once: only the direct one is used, and nothing counts twice', () => {
  const game = table();
  const ann = game.phone('Ann');
  const straight = ann.wire;
  let slow = 0;
  const roundabout = game.wire(ann, 2.5);
  const { send } = roundabout.a;
  roundabout.a.send = (message) => { if (message.t === 'view') slow++; send(message); };
  game.wait(3);
  slow = 0;
  game.host.start();
  answers(ann);
  assert.equal(slow, 0);
  assert.equal(game.score('Ann'), 20);
  straight.dead = true;
  game.wait(14);
  game.host.next();
  game.wait(3);
  assert.equal(ann.session.view.round, 2);
  assert.ok(slow > 0);
});

test('names, late players, a full game and people who go', () => {
  const game = table();
  const first = game.phone('Sarah');
  const second = game.phone('sarah');
  assert.equal(second.session.view.me.name, 'sarah 2');
  game.host.start();
  const late = game.phone('Tom', 'kids');
  assert.equal(late.session.view.phase, 'ask');
  assert.equal(late.session.view.pick, true);
  assert.equal(late.session.view.players.length, 3);
  [first, second, late].forEach((guest) => answers(guest));
  assert.equal(late.session.view.phase, 'scores');
  const later = game.phone('Una');
  assert.equal(later.session.view.question, undefined, 'the next round is hers');
  game.host.next();
  assert.equal(later.session.view.phase, 'ask');
  later.session.leave();
  assert.equal(first.session.view.players.length, 3);
  game.host.remove(late.session.view.me.id);
  assert.equal(late.ended, 'removed');
  assert.equal(first.session.view.players.length, 2);
  for (let i = 2; i < MOST_PLAYERS; i++) game.phone(`Player ${i}`);
  const extra = game.phone('One too many');
  assert.equal(extra.ended, 'full');
  assert.equal(game.host.room.players.length, MOST_PLAYERS);
  game.host.close();
  assert.equal(first.ended, 'closed');
});

test('a phone with another version is told so', () => {
  const game = table();
  const guest = game.phone('Ann');
  const link = { send: (message) => { link.got = message; }, close() {} };
  game.host.open(link);
  game.host.receive(link, { t: 'hello', v: 99, token: newToken(), name: 'New' });
  assert.deepEqual(link.got, { t: 'bye', why: 'version' });
  assert.equal(guest.ended, null);
});

test('with a time limit, a round ends by itself', () => {
  const game = table({ settings: { timer: 30 } });
  const [ann] = [game.phone('Ann'), game.phone('Bo')];
  game.host.start();
  assert.ok(ann.session.view.endsAt > 0);
  answers(ann);
  game.wait(25);
  assert.equal(ann.session.view.phase, 'ask');
  game.wait(10);
  assert.equal(ann.session.view.phase, 'scores');
  const { groups } = ann.session.view;
  assert.ok(!('said' in groups.flatMap((group) => group.players)[1]), 'Bo didn’t get to answer');
});

test('a game doesn’t run on by itself when everyone has gone', () => {
  const game = table();
  const ann = game.phone('Ann');
  game.host.start();
  answers(ann);
  game.host.next();
  const { round } = game.host.room;
  ann.wire.dead = true;
  game.wait(300, { asleep: [ann] });
  assert.equal(game.host.room.round, round);
  assert.equal(game.host.room.phase, 'ask');
});

test('“my answer means the same” counts until the next round', () => {
  const game = table();
  const [ann, bo] = [game.phone('Ann', 'adults'), game.phone('Bo', 'adults')];
  game.host.start();
  answers(ann, false);
  answers(bo);
  assert.equal(ann.session.view.phase, 'scores');
  assert.equal(game.score('Ann'), 0);
  ann.session.claim();
  assert.equal(game.score('Ann'), 20);
  assert.equal(ann.session.result.how, 'counted');
  bo.session.claim();
  assert.equal(game.score('Bo'), 20);
  game.host.next();
  ann.session.answer({ right: false, said: null });
  ann.session.claim();
  assert.equal(game.host.room.players[0].result.right, false, 'a pass can’t be claimed');
});

test('a small set of questions runs out without trouble', () => {
  const pool = QUESTIONS.filter((question) => question.topic === 'people').slice(0, 4);
  let room = newRoom({ code: 'ABCDE', secret: 's', settings: { ...SETTINGS, rounds: 12, topics: ['people'] } });
  for (const who of ['kids', 'mixed', 'adults']) ({ room } = join(room, { token: `token of ${who}`, name: who, who }));
  const game = table({ settings: { rounds: 12, topics: ['people'] } });
  game.host.events.context = () => ({ pool, seen: {} });
  game.host.room = { ...room, rev: 5000 };
  game.host.start();
  let rounds = 0;
  while (game.host.room.phase !== 'end' && rounds < 20) { rounds++; game.host.next(); game.host.next(); }
  assert.ok(rounds >= 1 && rounds <= 4);
  assert.equal(game.host.room.phase, 'end');
});

test('every view fits in one message', () => {
  let room = newRoom({ code: 'ABCDE', secret: 's', settings: SETTINGS });
  for (let i = 0; i < MOST_PLAYERS; i++) ({ room } = join(room, { token: `token ${i} of many`, name: `Player number ${i}`, who: ['kids', 'mixed', 'adults'][i % 3] }));
  let longest = 0;
  for (let i = 0; i < 40; i++) {
    room = start(room, { pool: poolFor(QUESTIONS, SETTINGS) });
    const over = { ...room, phase: 'scores', players: room.players.map((player) => ({ ...player, result: { right: false, helped: false, said: 'x'.repeat(80), how: 'exact' } })) };
    for (const one of [room, over]) for (const player of one.players) longest = Math.max(longest, JSON.stringify(viewFor(one, player.id, { byId, isHere: () => true })).length);
  }
  assert.ok(longest < 14_000, `${longest} characters`);
});

test('the backup locks what it sends', async () => {
  const { key, topic } = await keysFor('ABCDE');
  const other = await keysFor('ABCDF');
  assert.match(topic, /^[0-9a-f]{32}$/);
  assert.notEqual(topic, other.topic);
  const locked = await lock(key, { said: 'Nephi’s name' });
  assert.doesNotMatch(atob(locked), /Nephi/);
  assert.deepEqual(await unlock(key, locked), { said: 'Nephi’s name' });
  assert.equal(await unlock(other.key, locked), null);
  assert.equal(await unlock(key, 'rubbish'), null);
});
