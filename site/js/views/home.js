import { h, plural } from '../dom.js';
import { QUESTIONS } from '../../questions/index.js';
import * as store from '../store.js';
import { waitingGame } from '../online/together.js';
import { NAME, REPO, answerBlock, plate, questionText } from './parts.js';

const SAMPLES = ['t02', 'n04', 't20', 's11', 'l16', 'p23'];

function sample() {
  let index = Math.floor(Math.random() * SAMPLES.length);
  const holder = h('div.sample');
  const show = (open, turned) => {
    const question = QUESTIONS.find((one) => one.id === SAMPLES[index]);
    holder.replaceChildren(plate({ turned, label: 'A sample question' },
      h('p.plate-label', 'Try one'),
      [questionText(question)].flat().map(asParagraph),
      open
        ? [answerBlock(question), h('button.on-plate', { type: 'button', onclick: () => { index = (index + 1) % SAMPLES.length; show(false, true); holder.querySelector('button').focus(); } }, 'Try another')]
        : h('button.on-plate', { type: 'button', onclick: () => { show(true, false); holder.querySelector('button').focus(); } }, 'Show the answer')));
  };
  show(false, false);
  return holder;
}

/** On the front page the sample must not be the page's main heading. */
function asParagraph(node) {
  if (node.tagName !== 'H1') return node;
  const p = h('p', { class: node.className, 'data-size': node.dataset.size });
  p.append(...node.childNodes);
  return p;
}

export function homeView({ go }) {
  const missed = store.get('missed', []);
  const teams = store.get('teams');
  const solo = store.get('solo');
  const together = waitingGame();
  const saved = [
    together && h('button.saved', { type: 'button', onclick: () => go('together') }, h('strong', `Go back to game ${together.code}`), h('span', together.role === 'host' ? 'On separate phones. This device runs it' : 'On separate phones')),
    teams && h('button.saved', { type: 'button', onclick: () => go('teams') }, h('strong', 'Go on with your team game'), h('span', `Round ${teams.round} of ${teams.settings.rounds}: ${teams.teams.map((team) => team.name).join(', ')}`)),
    solo && h('button.saved', { type: 'button', onclick: () => go('solo') }, h('strong', 'Go on with your own game'), h('span', `Question ${Math.min(solo.asked.length + 1, solo.total)} of ${solo.total}`)),
    missed.length > 0 && h('button.saved', { type: 'button', onclick: () => go('review') }, h('strong', 'Go over what you missed'), h('span', `${plural(missed.length, 'question')} waiting`)),
  ].filter(Boolean);

  return {
    title: NAME,
    node: h('div.home',
      h('main',
        h('div.hero', h('div.hero-text',
          h('h1.wordmark', { tabindex: '-1' }, 'Search ', h('br'), 'Diligently'),
          h('p.lead', 'A free question game on the Book of Mormon and Church history for one player, a family or a class. Every answer comes with its source.'),
          h('div.hero-actions',
            h('button.primary.big', { type: 'button', onclick: () => go('teams-setup') }, h('span', 'Play with teams', h('small', 'Everyone at one screen'))),
            h('button.primary.big', { type: 'button', onclick: () => go('phones') }, h('span', 'Play on separate phones', h('small', 'Everyone answers at once'))),
            h('button.secondary.big', { type: 'button', onclick: () => go('solo-setup') }, 'Play on your own')),
          saved.length > 0 && h('div.saved-list', saved)),
        sample()),
        h('div.points',
        h('div', h('h2', 'Kids and adults in the same game'), h('p', 'Each team gets questions at its own level. They get harder after two right answers and easier after a miss.')),
        h('div', h('h2', 'Answer in your own words'), h('p', '“Moroni” counts for Captain Moroni, “2nd Nephi” counts for 2 Nephi, and small spelling slips are fine.')),
        h('div', h('h2', 'Then read it for yourself'), h('p', 'Each answer links to its verse, or to a page on the Church’s site. The ones you miss are saved so you can go over them.')))),
      footer(go)),
  };
}

export function footer(go) {
  return h('footer.foot',
    h('p.foot-links',
      h('button.link', { type: 'button', onclick: () => go('questions') }, `Look through all ${QUESTIONS.length} questions`),
      h('button.link', { type: 'button', onclick: () => go('about') }, 'About the game'),
      h('a', { href: REPO, target: '_blank', rel: 'noopener' }, 'Source code')),
    h('p', 'Made by ', h('a', { href: 'https://bell-kevin.github.io/' }, 'Kevin Bell'), '. This isn’t an official product of The Church of Jesus Christ of Latter-day Saints.'));
}
