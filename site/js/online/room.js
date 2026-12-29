// The rules of a game on separate devices. Like game.js, it has no screen code and no network
// code: a room is a plain object that can be saved and picked up again.
//
// Everyone answers at the same time. In each round there is one topic, and one question for each
// level someone in the game is at, so players at the same level get the same question.

import { POINTS } from '../game.js';
import { WHO, choicesFor, nextLevel, pickQuestion } from '../pick.js';
import { cleanName } from './messages.js';

export const MOST_PLAYERS = 20;
export const COLORS = 12;

export function newRoom({ code, secret, settings }) {
  return {
    v: 1, code, secret, rev: 1, phase: 'lobby', round: 0, deal: 0, topic: null, settings,
    players: [], groups: [], used: [], last: [], ids: 0,
  };
}

const withPlayer = (room, id, patch) => ({ ...room, players: room.players.map((player) => (player.id === id ? { ...player, ...patch } : player)) });

export const playerWith = (room, token) => room.players.find((player) => player.token === token);

/** A second Sarah becomes "Sarah 2". */
function freeName(room, wanted, id) {
  const taken = new Set(room.players.filter((player) => player.id !== id).map((player) => player.name.toLowerCase()));
  const name = cleanName(wanted) || 'Player';
  if (!taken.has(name.toLowerCase())) return name;
  for (let number = 2; ; number++) {
    const next = `${[...name].slice(0, 13).join('').trim()} ${number}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

function freeColor(room) {
  const count = new Array(COLORS).fill(0);
  room.players.forEach((player) => { count[player.color]++; });
  return count.indexOf(Math.min(...count));
}

/** Gives a device its place, the old one if it had one. The place is null when the game is full. */
export function join(room, { token, name, who, host = false }) {
  const old = playerWith(room, token);
  if (old) {
    if (room.phase !== 'lobby') return { room, player: old };
    const patch = { name: freeName(room, name || old.name, old.id), ...(who !== old.who ? { who, level: WHO[who].start, run: 0 } : {}) };
    const next = withPlayer(room, old.id, patch);
    return { room: next, player: playerWith(next, token) };
  }
  if (room.players.length >= MOST_PLAYERS) return { room, player: null };
  const player = {
    id: room.ids + 1, token, host, name: freeName(room, name, 0), who, color: freeColor(room), score: 0,
    level: WHO[who].start, run: 0, group: null, result: null, ready: false, log: [],
  };
  // Someone who comes in the middle of a round answers the question nearest their level.
  if (room.phase === 'ask') player.group = nearest(room.groups, player.level);
  return { room: { ...room, ids: player.id, players: [...room.players, player] }, player };
}

export const remove = (room, id) => ({ ...room, players: room.players.filter((player) => player.id !== id) });

function nearest(groups, level) {
  let best = 0;
  groups.forEach((group, index) => { if (Math.abs(group.level - level) < Math.abs(groups[best].level - level)) best = index; });
  return best;
}

/** The topic whose unused questions come closest to every level in the game, and not one of the last two. */
function roundTopic(pool, levels, { used, last, random }) {
  const usedIds = new Set(used);
  const open = pool.filter((question) => !usedIds.has(question.id));
  let best = null;
  let bestCost = Infinity;
  for (const topic of new Set(open.map((question) => question.topic))) {
    const here = open.filter((question) => question.topic === topic);
    const off = levels.reduce((sum, level) => sum + Math.min(...here.map((question) => Math.abs(question.level - level))), 0);
    const cost = off * 2 + (last.includes(topic) ? 3 : 0) + random();
    if (cost < bestCost) [best, bestCost] = [topic, cost];
  }
  return best;
}

function dealRound(room, { pool, seen = {}, random = Math.random }) {
  const levels = [...new Set(room.players.map((player) => player.level))].sort((a, b) => a - b);
  const topic = roundTopic(pool, levels, { used: room.used, last: room.last, random });
  if (!topic) return { ...room, phase: 'end', groups: [] };
  const groups = [];
  const at = {};
  for (const level of levels) {
    const question = pickQuestion(pool, { level, used: [...room.used, ...groups.map((group) => group.id)], seen, topic, random });
    // With few questions left, two levels can share one.
    if (question) groups.push({ id: question.id, level: question.level, choices: choicesFor(question, random) });
    at[level] = question ? groups.length - 1 : nearest(groups, level);
  }
  return {
    ...room, phase: 'ask', topic, groups, round: room.round + 1, deal: room.deal + 1,
    used: [...room.used, ...groups.map((group) => group.id)], last: [...room.last, topic].slice(-2),
    players: room.players.map((player) => ({ ...player, group: at[player.level], result: null, ready: false })),
  };
}

/** Starts a game with everyone at zero. Questions from the game before don't come back while there are enough others. */
export function start(room, context) {
  const levels = new Set(room.players.map((player) => player.level)).size;
  const left = context.pool.filter((question) => !room.used.includes(question.id)).length;
  return dealRound({
    ...room, round: 0, used: left >= room.settings.rounds * levels ? room.used : [],
    players: room.players.map((player) => ({ ...player, score: 0, log: [] })),
  }, context);
}

export const isLast = (room) => room.round === room.settings.rounds;

export function worth(room, helped = false) {
  return (helped ? POINTS / 2 : POINTS) * (isLast(room) ? 2 : 1);
}

export const plus = (room, player) => (player.result?.right ? worth(room, player.result.helped) : 0);

/** What a player has now, with this round once it is over. */
export const total = (room, player) => player.score + (room.phase === 'scores' ? plus(room, player) : 0);

/** Choices come with a pick from the start for kids, for question types that need them, and when the whole game is set to them. */
export const alwaysChoices = (room, player, question) => player.who === 'kids' || room.settings.answers === 'pick' || Boolean(question.choicesOnly);

/** An answer from a player. An answer that counted as wrong can still be claimed until the next round starts. */
export function answer(room, id, { deal, right, helped, said, how }) {
  const player = room.players.find((one) => one.id === id);
  if (!player || deal !== room.deal || player.group === null) return room;
  const claim = how === 'counted' && player.result && !player.result.right && player.result.said !== null;
  if (claim && ['ask', 'scores'].includes(room.phase)) return withPlayer(room, id, { result: { ...player.result, right: true, how } });
  if (room.phase !== 'ask' || player.result) return room;
  return withPlayer(room, id, { result: { right: right === true, helped: helped === true, said: said ?? null, how: how ?? null } });
}

export const ready = (room, id, deal) => (room.phase === 'scores' && deal === room.deal ? withPlayer(room, id, { ready: true }) : room);

export const closeRound = (room) => (room.phase === 'ask' ? { ...room, phase: 'scores' } : room);

/** Writes the round down, and deals the next one or ends the game. */
export function goOn(room, context) {
  if (room.phase !== 'scores') return room;
  const players = room.players.map((player) => {
    if (player.group === null) return player;
    const { result } = player;
    return {
      ...player, score: player.score + plus(room, player), group: null, result: null, ready: false,
      // Someone who wasn't there to answer stays at their level.
      ...(result ? nextLevel(player, result, WHO[player.who]) : {}),
      log: [...player.log, { id: room.groups[player.group].id, right: Boolean(result?.right) }],
    };
  });
  const written = { ...room, players };
  return isLast(room) ? { ...written, phase: 'end', groups: [] } : dealRound(written, context);
}

/** Back to where people come in, with everyone who is still here. Levels stay, since they have been found out. */
export function toLobby(room) {
  return { ...room, phase: 'lobby', round: 0, groups: [], topic: null, players: room.players.map((player) => ({ ...player, score: 0, group: null, result: null, ready: false, log: [] })) };
}

/** Best first. Players with the same score share a place. */
export function standings(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({ ...player, place: sorted.findIndex((one) => one.score === player.score) + 1 }));
}

/**
 * What one player's device gets to show, or the shared screen when `id` is null.
 * It holds the answer to the player's own question, but nobody else's answers until the round is over.
 * @param {{ byId: (id: string) => object, isHere: (id: number) => boolean }} context
 */
export function viewFor(room, id, { byId, isHere }) {
  const over = room.phase === 'scores';
  const me = room.players.find((player) => player.id === id) || null;
  const view = {
    phase: room.phase, code: room.code, deal: room.deal, round: room.round, rounds: room.settings.rounds, topic: room.topic,
    double: isLast(room), worth: room.phase === 'ask' ? worth(room) : 0, timer: room.settings.timer,
    me: me && { id: me.id, name: me.name, who: me.who, color: me.color, host: me.host },
    players: room.players.map((player) => ({
      id: player.id, name: player.name, color: player.color, score: total(room, player), plus: over ? plus(room, player) : 0,
      host: player.host, here: isHere(player.id), done: Boolean(player.result), ready: player.ready,
    })),
  };
  if (me && (room.phase === 'ask' || over) && me.group !== null) {
    const group = room.groups[me.group];
    const question = byId(group.id);
    Object.assign(view, { question, choices: group.choices, pick: alwaysChoices(room, me, question), result: me.result });
  }
  if (over || (!me && room.phase === 'ask')) {
    view.groups = room.groups.map((group, index) => ({
      id: group.id,
      players: room.players.filter((player) => player.group === index).map((player) => ({ id: player.id, ...(over ? { right: Boolean(player.result?.right), said: player.result ? player.result.said : undefined } : {}) })),
    })).filter((group) => group.players.length);
  }
  if (room.phase === 'end') {
    const log = me ? me.log : Object.values(Object.fromEntries(room.players.flatMap((player) => player.log).map((one) => [one.id, one])));
    view.log = me ? log : log.map((one) => ({ id: one.id, right: room.players.every((player) => player.log.every((other) => other.id !== one.id || other.right)) }));
  }
  return view;
}

/** Reads a saved room, or null if it can't be picked up. */
export function readRoom(raw) {
  if (!raw || raw.v !== 1 || typeof raw.code !== 'string' || typeof raw.secret !== 'string' || !Array.isArray(raw.players) || !Array.isArray(raw.groups) || !raw.settings) return null;
  return raw;
}
