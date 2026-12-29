import { h, icon, listOf, plural } from '../dom.js';
import { QUESTIONS, TOPICS } from '../../questions/index.js';
import { BOOK_NAMES } from '../refs.js';
import { WHO, poolFor } from '../pick.js';
import * as store from '../store.js';
import { segment, topBar } from './parts.js';

export const DEFAULT_TOPICS = TOPICS.filter((topic) => !topic.off).map((topic) => topic.id);
const TEAM_NAMES = ['Liahona', 'Cumorah', 'Bountiful', 'Deseret', 'Zarahemla', 'Curelom'];
const MOST_TEAMS = TEAM_NAMES.length;

export function savedScope() {
  const scope = store.get('scope', {});
  const topics = (scope.topics || DEFAULT_TOPICS).filter((id) => TOPICS.some((topic) => topic.id === id));
  return { topics: [...(topics.length ? topics : DEFAULT_TOPICS)], books: (scope.books || []).filter((book) => BOOK_NAMES.includes(book)) };
}

/** Topics and books, folded away until someone wants them. */
export function scopePicker(scope, onChange) {
  const summary = h('span.scope-now');
  const update = () => {
    const pool = poolFor(QUESTIONS, scope);
    const topics = scope.topics.length === DEFAULT_TOPICS.length && DEFAULT_TOPICS.every((id) => scope.topics.includes(id))
      ? 'All topics'
      : listOf(TOPICS.filter((topic) => scope.topics.includes(topic.id)).map((topic) => topic.name)) || 'No topics';
    const books = scope.books.length ? listOf(BOOK_NAMES.filter((book) => scope.books.includes(book))) : 'the whole book';
    summary.textContent = `${topics}, ${books} (${plural(pool.length, 'question')})`;
    store.set('scope', scope);
    onChange(pool);
  };
  const toggle = (list, id, on) => { const at = list.indexOf(id); if (on && at < 0) list.push(id); if (!on && at >= 0) list.splice(at, 1); update(); };
  const node = h('details.scope',
    h('summary', h('span.scope-title', 'Topics and books'), summary),
    h('fieldset', h('legend', 'Topics'),
      h('div.topic-grid', TOPICS.map((topic) => h('label.topic-pick',
        h('input', { type: 'checkbox', checked: scope.topics.includes(topic.id), onchange: (event) => toggle(scope.topics, topic.id, event.target.checked) }),
        h('span', h('strong', topic.name), h('small', topic.about)))))),
    h('fieldset', h('legend', 'Only from these books'),
      h('p.hint', 'Studying one part right now? Choose its books. With none chosen, questions come from all of them.'),
      h('div.book-row', BOOK_NAMES.map((book) => h('label.chip',
        h('input', { type: 'checkbox', checked: scope.books.includes(book), onchange: (event) => toggle(scope.books, book, event.target.checked) }),
        h('span', book)))),
      h('p.hint', 'Church history questions are left out when you choose books.')));
  return { node, update };
}

export function soloSetup({ go, startSoloGame }) {
  const settings = { count: 10, answers: 'type', level: store.get('level', 2), ...store.get('soloSettings', {}) };
  settings.level = store.get('level', 2);
  const scope = savedScope();
  const start = h('button.primary.big', { type: 'submit' }, 'Start');
  const problem = h('p.problem', { role: 'status' });
  const picker = scopePicker(scope, (pool) => {
    start.disabled = pool.length === 0;
    problem.textContent = pool.length === 0 ? 'No questions fit. Add a topic or a book.' : '';
  });
  const levels = [[1, 'Starter'], [2, 'Easy'], [3, 'Medium'], [4, 'Hard'], [5, 'Expert']];
  const node = h('div.screen',
    topBar({ onBack: () => go('home') }),
    h('main.setup', h('form', { onsubmit: (event) => { event.preventDefault(); store.set('soloSettings', { count: settings.count, answers: settings.answers }); startSoloGame({ ...settings, ...scope }); } },
      h('h1', { tabindex: '-1' }, 'Play on your own'),
      segment({ label: 'How do you want to answer?', value: settings.answers, onChange: (value) => { settings.answers = value; }, options: [{ value: 'type', name: 'Type it' }, { value: 'pick', name: 'Pick from four' }] }),
      segment({ label: 'Where should it start?', value: settings.level, onChange: (value) => { settings.level = value; }, options: levels.map(([value, name]) => ({ value, name })), hint: 'After that it follows you: two right in a row moves you up, and a miss moves you down.' }),
      segment({ label: 'How many questions?', value: settings.count, onChange: (value) => { settings.count = value; }, options: [5, 10, 20].map((value) => ({ value, name: String(value) })) }),
      picker.node, problem, start)));
  picker.update();
  return { title: 'Play on your own', node };
}

export function teamsSetup({ go, startTeamGame }) {
  const old = store.get('teamSettings', {});
  const settings = { rounds: old.rounds || 5, timer: old.timer ?? 0 };
  let teams = (old.teams || [{ name: TEAM_NAMES[0], who: 'mixed' }, { name: TEAM_NAMES[1], who: 'mixed' }]).slice(0, MOST_TEAMS).map((team, color) => ({ ...team, color }));
  const scope = savedScope();
  const start = h('button.primary.big', { type: 'submit' }, 'Start the game');
  const problem = h('p.problem', { role: 'status' });
  const picker = scopePicker(scope, (pool) => {
    start.disabled = pool.length === 0;
    problem.textContent = pool.length === 0 ? 'No questions fit. Add a topic or a book.' : '';
  });
  const list = h('ol.team-list');
  const add = h('button.secondary.add-team', { type: 'button', onclick: () => {
    const free = TEAM_NAMES.find((name) => !teams.some((team) => team.name === name));
    teams.push({ name: free, who: 'mixed', color: teams.length });
    draw();
    list.lastElementChild.querySelector('input').focus();
  } }, icon('plus'), 'Add a team');

  function draw() {
    teams = teams.map((team, color) => ({ ...team, color }));
    list.replaceChildren(...teams.map((team, index) => h('li.team-row', { 'data-team': team.color },
      h('label.team-name', h('span.sr', `Name of team ${index + 1}`),
        h('input', { type: 'text', value: team.name, maxlength: 18, autocomplete: 'off', oninput: (event) => { teams[index].name = event.target.value; }, onfocus: (event) => event.target.select(), onkeydown: (event) => { if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); } } })),
      h('div.who', { role: 'radiogroup', 'aria-label': `Who is on team ${index + 1}` }, Object.entries(WHO).map(([id, who]) => h('label', { title: who.about },
        h('input', { type: 'radio', name: `who-${index}`, value: id, checked: team.who === id, onchange: () => { teams[index].who = id; } }), h('span', who.name)))),
      teams.length > 2 && h('button.quiet.icon-only', { type: 'button', 'aria-label': `Remove ${team.name || `team ${index + 1}`}`, onclick: () => { teams.splice(index, 1); draw(); add.focus(); } }, icon('close')))));
    add.hidden = teams.length >= MOST_TEAMS;
  }
  draw();

  const node = h('div.screen',
    topBar({ onBack: () => go('home') }),
    h('main.setup', h('form', { onsubmit: (event) => {
      event.preventDefault();
      const named = teams.map((team, index) => ({ ...team, name: team.name.trim() || TEAM_NAMES[index] }));
      store.set('teamSettings', { ...settings, teams: named.map(({ name, who }) => ({ name, who })) });
      startTeamGame({ ...settings, ...scope, teams: named });
    } },
      h('h1', { tabindex: '-1' }, 'Play with teams'),
      h('p.lead', 'One phone, laptop or TV is enough. Teams take turns, and the rest write their answers down.'),
      h('fieldset.teams', h('legend', 'Who is playing?'), list, add,
        h('p.hint', 'Kids get easy questions with choices. Mixed starts easy. Adults start in the middle and get hard ones.')),
      segment({ label: 'How many rounds?', value: settings.rounds, onChange: (value) => { settings.rounds = value; }, options: [3, 5, 8].map((value) => ({ value, name: String(value) })), hint: 'Each team gets one question a round. The last round counts double.' }),
      segment({ label: 'Time to answer', value: settings.timer, onChange: (value) => { settings.timer = value; }, options: [{ value: 0, name: 'No limit' }, { value: 30, name: '30 seconds' }, { value: 60, name: '1 minute' }] }),
      picker.node, problem, start)));
  picker.update();
  return { title: 'Play with teams', node };
}
