// The rules of both games. No screen code here, so the tests can play whole games.
// A game is a plain object that can be saved and picked up again.

import { WHO, choicesFor, nextLevel, offerTopics, pickQuestion } from './pick.js';

export const POINTS = 20;

/* ---------- On your own ---------- */

export function startSolo(settings, { pool, seen, random }) {
  const game = {
    kind: 'solo', settings, level: settings.level, run: 0, asked: [], phase: 'ask',
    question: null, choices: null, where: false, queue: settings.review ? pool.map((question) => question.id) : null,
  };
  game.total = settings.review ? Math.min(pool.length, settings.count) : Math.min(settings.count, pool.length);
  return nextSolo(game, { pool, seen, random });
}

function nextSolo(game, { pool, seen, random }) {
  if (game.asked.length >= game.total) return { ...game, phase: 'end', question: null };
  const used = game.asked.map((one) => one.id);
  const question = game.queue
    ? pool.find((one) => one.id === game.queue[game.asked.length])
    : pickQuestion(pool, { level: game.level, used, seen, random });
  if (!question) return { ...game, phase: 'end', question: null };
  const pick = game.settings.answers === 'pick' || question.choicesOnly;
  return {
    ...game, phase: 'ask', question: question.id, where: false, helped: false, picked: null, how: null,
    choices: pick ? choicesFor(question, random) : null,
  };
}

export function soloHelp(game, question, kind, random) {
  if (kind === 'where') return { ...game, where: true, helped: true };
  return { ...game, choices: choicesFor(question, random), helped: true };
}

/** result: { right, picked?, how? } */
export function answerSolo(game, result) {
  const entry = { id: game.question, right: result.right, helped: game.helped };
  const level = nextLevel(game, { right: result.right, helped: game.helped });
  return { ...game, ...level, before: { level: game.level, run: game.run }, phase: 'reveal', picked: result.picked ?? null, how: result.how ?? null, asked: [...game.asked, entry] };
}

/** "My answer means the same": the player knows better than the checker. */
export function countAsRight(game) {
  const asked = [...game.asked];
  asked[asked.length - 1] = { ...asked.at(-1), right: true };
  return { ...game, ...nextLevel(game.before, { right: true, helped: game.helped }), asked, how: 'counted' };
}

export const continueSolo = nextSolo;

/* ---------- With teams ---------- */

export function startTeams(settings, { pool, random }) {
  const teams = settings.teams.map((team) => ({ ...team, score: 0, level: WHO[team.who].start, run: 0 }));
  const game = { kind: 'teams', settings, teams, turn: 0, round: 1, log: [], phase: 'pick', question: null };
  return offer(game, { pool, random });
}

function offer(game, { pool, random }) {
  const used = game.log.map((one) => one.id);
  const topics = offerTopics(pool, { level: game.teams[game.turn].level, used, last: game.last || [], random });
  if (!topics.length) return { ...game, phase: 'end', question: null };
  return { ...game, phase: 'pick', offer: topics, question: null, choices: null, where: false, helped: false, picked: null };
}

export function chooseTopic(game, topic, { pool, seen, random }) {
  const team = game.teams[game.turn];
  const question = pickQuestion(pool, { level: team.level, used: game.log.map((one) => one.id), seen, topic, random });
  const always = team.who === 'kids' || question.choicesOnly;
  return { ...game, phase: 'ask', question: question.id, last: [...(game.last || []), topic].slice(-2), choices: always ? choicesFor(question, random) : null };
}

export function teamHelp(game, question, kind, random) {
  if (kind === 'where') return { ...game, where: true, helped: true };
  return { ...game, choices: choicesFor(question, random), helped: true };
}

export const showAnswer = (game, picked = null) => ({ ...game, phase: 'reveal', picked });

export const isLastRound = (game) => game.round === game.settings.rounds;

/** What each team would get: full points on its own turn (half with help), half for writing it down on another's. */
export function worth(game, index) {
  const double = isLastRound(game) ? 2 : 1;
  if (index !== game.turn) return (POINTS / 2) * double;
  return (game.helped ? POINTS / 2 : POINTS) * double;
}

/** rightTeams: the indexes of the teams that had the answer. */
export function scoreTurn(game, rightTeams, { pool, random }) {
  const teams = game.teams.map((team, index) => {
    const right = rightTeams.includes(index);
    const scored = { ...team, score: team.score + (right ? worth(game, index) : 0) };
    if (index !== game.turn) return scored;
    return { ...scored, ...nextLevel(team, { right, helped: game.helped }, WHO[team.who]) };
  });
  const log = [...game.log, { id: game.question, team: game.turn, right: rightTeams }];
  const lastTeam = game.turn === teams.length - 1;
  const next = { ...game, teams, log, turn: lastTeam ? 0 : game.turn + 1, round: lastTeam ? game.round + 1 : game.round };
  if (next.round > game.settings.rounds) return { ...next, round: game.round, phase: 'end', question: null };
  return offer(next, { pool, random });
}

export function fixScore(game, index, change) {
  return { ...game, teams: game.teams.map((team, i) => (i === index ? { ...team, score: Math.max(0, team.score + change) } : team)) };
}

/** Best first. Teams with the same score share a place. */
export function standings(game) {
  const sorted = game.teams.map((team, index) => ({ ...team, index })).sort((a, b) => b.score - a.score);
  return sorted.map((team) => ({ ...team, place: sorted.findIndex((one) => one.score === team.score) + 1 }));
}
