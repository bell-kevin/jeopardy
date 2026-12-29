// Starts the page, moves between screens, and saves games in progress.
import { QUESTIONS } from '../questions/index.js';
import * as store from './store.js';
import { poolFor } from './pick.js';
import { answerSolo, chooseTopic, continueSolo, countAsRight, fixScore, scoreTurn, showAnswer, soloHelp, startSolo, startTeams, teamHelp } from './game.js';
import { homeView } from './views/home.js';
import { soloSetup, teamsSetup } from './views/setup.js';
import { soloView } from './views/solo.js';
import { scoreDialog, teamsView } from './views/teams.js';
import { browseView } from './views/browse.js';
import { aboutView } from './views/about.js';
import { hostSetup, joinView, linkedCode, phonesView } from './views/phones.js';
import { togetherView } from './views/together.js';
import { readCode } from './online/messages.js';
import { forget, waitingGame } from './online/together.js';
import { NAME } from './views/parts.js';

const root = document.getElementById('app');
const byId = (id) => QUESTIONS.find((question) => question.id === id);
let cleanup = null;

const poolOf = (settings) => (settings.review ? settings.review.map(byId).filter(Boolean) : poolFor(QUESTIONS, settings));
const context = (game) => ({ pool: poolOf(game.settings), seen: store.get('seen', {}) });

/* ---------- Moving between screens ---------- */

/** With `instead`, the screen before this one is left out of the browser's history. */
function go(place, { instead = false } = {}) {
  if (instead) { history.replaceState(null, '', `#/${place}`); show(); return; }
  if (location.hash.slice(2) === place || (place === 'home' && !location.hash.slice(2))) show();
  else location.hash = place === 'home' ? '#/' : `#/${place}`;
}

const SCREENS = {
  home: () => homeView({ go }),
  'solo-setup': () => soloSetup({ go, startSoloGame }),
  'teams-setup': () => teamsSetup({ go, startTeamGame }),
  questions: () => browseView({ go }),
  about: () => aboutView({ go }),
  phones: () => phonesView({ go }),
  host: () => hostSetup({ go }),
  join: (typed) => { const code = readCode(typed || ''); return code && joinView({ go, code }); },
  together: () => togetherView({ go, setTitle }),
  solo: () => {
    const game = store.get('solo') || soloDone;
    return game ? soloView({ game, act: soloActions, go }) : null;
  },
  teams: () => {
    const game = store.get('teams') || teamsDone;
    return game ? teamsView({ game, act: teamActions, go }) : null;
  },
  review: () => {
    const missed = store.get('missed', []);
    if (!missed.length) return null;
    startSoloGame({ review: missed.slice(0, 20), count: 20, level: store.get('level', 2), answers: store.get('soloSettings', {}).answers || 'type' });
    return undefined;
  },
};

const setTitle = (title) => { document.title = title === NAME ? `${NAME}: a Book of Mormon and Church history game` : `${title} | ${NAME}`; };

function show() {
  const [place, detail] = (location.hash.slice(2) || 'home').split('/');
  let view;
  try {
    view = (SCREENS[place] || SCREENS.home)(detail);
  } catch (error) {
    // A saved game from an older version can be unreadable. Drop it rather than get stuck on it.
    console.error(error);
    store.set('solo', null);
    store.set('teams', null);
    if (place === 'together') forget();
    view = null;
  }
  if (view === undefined) return;
  if (view === null) { location.replace('#/'); if (place === 'home') return; view = SCREENS.home(); }
  if (cleanup) cleanup();
  cleanup = view.cleanup || null;
  root.replaceChildren(view.node);
  setTitle(view.title);
  scrollTo(0, 0);
  const target = view.focus || (view.focusSelector && root.querySelector(view.focusSelector)) || (shownOnce && root.querySelector('h1'));
  if (target) target.focus({ preventScroll: true });
  shownOnce = true;
}
let shownOnce = false;

/* ---------- On your own ---------- */

let soloDone = null;

function saveSolo(game) {
  soloDone = game.phase === 'end' ? game : null;
  store.set('solo', game.phase === 'end' ? null : game);
  if (!game.settings.review) store.set('level', game.level);
}

function startSoloGame(settings) {
  const game = startSolo(settings, { pool: poolOf(settings), seen: store.get('seen', {}) });
  saveSolo(game);
  if (game.question) store.markSeen(game.question);
  if (location.hash === '#/solo') show();
  else if (location.hash === '#/review') { location.replace('#/solo'); } else location.hash = '#/solo';
}

const changeSolo = (change) => {
  const game = change(store.get('solo') || soloDone);
  saveSolo(game);
  show();
};

const soloActions = {
  answer: (result) => changeSolo((game) => {
    if (game.phase !== 'ask') return game;
    store.markMissed(game.question, !result.right);
    return answerSolo(game, result);
  }),
  countIt: () => changeSolo((game) => { store.markMissed(game.question, false); return countAsRight(game); }),
  help: (kind) => changeSolo((game) => soloHelp(game, byId(game.question), kind)),
  next: () => changeSolo((game) => {
    const next = continueSolo(game, context(game));
    if (next.question) store.markSeen(next.question);
    return next;
  }),
  again: () => {
    if (soloDone.settings.review) go('review');
    else startSoloGame({ ...soloDone.settings, level: soloDone.level });
  },
};

/* ---------- With teams ---------- */

let teamsDone = null;

function saveTeams(game) {
  teamsDone = game.phase === 'end' ? game : null;
  store.set('teams', game.phase === 'end' ? null : game);
}

function startTeamGame(settings) {
  saveTeams(startTeams(settings, { pool: poolOf(settings) }));
  if (location.hash === '#/teams') show();
  else location.hash = '#/teams';
}

const changeTeams = (change) => {
  saveTeams(change(store.get('teams') || teamsDone));
  show();
};

const teamActions = {
  choose: (topic) => changeTeams((game) => {
    const next = chooseTopic(game, topic, context(game));
    store.markSeen(next.question);
    return { ...next, deadline: Date.now() + game.settings.timer * 1000 };
  }),
  help: (kind) => changeTeams((game) => teamHelp(game, byId(game.question), kind)),
  show: (picked) => changeTeams((game) => showAnswer(game, picked)),
  score: (right) => changeTeams((game) => (game.phase === 'reveal' ? scoreTurn(game, right, context(game)) : game)),
  fix: (index, change) => changeTeams((game) => fixScore(game, index, change)),
  openScore: (index) => {
    const dialog = scoreDialog({ game: store.get('teams') || teamsDone, index, act: teamActions });
    document.body.append(dialog);
    dialog.showModal();
  },
  again: () => { startTeamGame(teamsDone.settings); },
};

/* ---------- Keyboard: 1 to 4 or A to D pick a choice ---------- */

addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input, select, textarea') || document.querySelector('dialog[open]')) return;
  const key = '1234'.includes(event.key) ? event.key : { a: '1', b: '2', c: '3', d: '4' }[event.key.toLowerCase()];
  const choice = key && root.querySelector(`.choice[data-key="${key}"]:not(:disabled)`);
  if (choice) choice.click();
});

addEventListener('hashchange', show);

// Someone opened a link to a game on separate phones. If this phone is in that game already, it goes straight back.
const linked = linkedCode();
if (linked && !location.hash.startsWith('#/join/')) history.replaceState(null, '', waitingGame()?.code === linked ? '#/together' : `#/join/${linked}`);
show();

if ('serviceWorker' in navigator && isSecureContext) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
