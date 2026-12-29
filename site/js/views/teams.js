import { h, icon, listOf } from '../dom.js';
import { QUESTIONS, TOPICS } from '../../questions/index.js';
import { isLastRound, standings, worth } from '../game.js';
import { LEVEL_NAMES } from '../pick.js';
import { answerBlock, choiceList, fullScreenButton, plate, questionText, topBar, topicOf, verseList, whereToLook } from './parts.js';

const byId = (id) => QUESTIONS.find((question) => question.id === id);

function scoreboard(game, act) {
  return h('ul.scores', { 'aria-label': 'Scores' }, game.teams.map((team, index) => h('li', { 'data-team': team.color, 'data-up': index === game.turn && game.phase !== 'end' ? 'yes' : undefined },
    h('button', { type: 'button', disabled: game.phase !== 'pick', onclick: () => act.openScore(index) },
      h('span.score-name', team.name), h('span.score-points', String(team.score), h('span.sr', game.phase === 'pick' ? ' points. Change the score.' : ' points'))))));
}

function roundName(game) {
  return isLastRound(game) ? 'Last round, double points' : `Round ${game.round} of ${game.settings.rounds}`;
}

function timer(seconds, end) {
  const text = h('span.timer-text', String(seconds));
  const node = h('div.timer', { role: 'timer', 'aria-label': 'Time left', style: { '--left': '1' } }, text);
  const id = setInterval(() => {
    const left = Math.max(0, end - Date.now());
    text.textContent = String(Math.ceil(left / 1000));
    node.style.setProperty('--left', String(left / (seconds * 1000)));
    if (left <= 0) {
      clearInterval(id);
      node.dataset.done = 'yes';
      text.textContent = 'Time';
    }
  }, 100);
  return { node, stop: () => clearInterval(id) };
}

export function teamsView({ game, act, go }) {
  if (game.phase === 'end') return teamsEnd({ game, act, go });
  const team = game.teams[game.turn];
  const bar = topBar({ onBack: () => go('home'), middle: h('span.round', roundName(game)), actions: [fullScreenButton()] });

  if (game.phase === 'pick') {
    return {
      title: `${team.name}’s turn`,
      node: h('div.screen.playing.wide', bar, h('main.stage', h('div.pick', { 'data-team': team.color },
        h('h1', { tabindex: '-1' }, h('span.team-word', team.name), ' ', h('span', 'Choose a topic')),
        h('ul.topic-cards', game.offer.map((id) => {
          const topic = TOPICS.find((one) => one.id === id);
          return h('li', h('button.topic-card', { type: 'button', onclick: () => act.choose(id) },
            h('span.card-holes', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('strong', topic.name), h('span', topic.about)));
        }))), scoreboard(game, act))),
    };
  }

  const question = byId(game.question);
  const label = `${topicOf(question).name} · ${LEVEL_NAMES[question.level]}`;

  if (game.phase === 'ask') {
    const clock = game.settings.timer ? timer(game.settings.timer, game.deadline) : null;
    const show = h('button.primary.big', { type: 'button', onclick: () => act.show(null) }, 'Show the answer');
    return {
      title: question.q, cleanup: clock ? clock.stop : undefined,
      node: h('div.screen.playing.wide', { 'data-team': team.color }, bar, h('main.stage', h('div.ask',
        h('div.turn-line', h('p', h('span.team-word', team.name), ` answers for ${worth(game, game.turn)} points`), clock && clock.node),
        plate({ turned: true, label: 'Question' },
          h('p.plate-label', label),
          questionText(question),
          game.where && h('p.where', whereToLook(question)),
          game.choices && choiceList({ choices: game.choices, onPick: (choice) => act.show(choice) })),
        h('div.actions', show,
          !game.choices && h('button.secondary', { type: 'button', onclick: () => act.help('choices') }, 'Show choices for half'),
          !game.where && h('button.secondary', { type: 'button', onclick: () => act.help('where') }, 'Where to look for half'))),
      scoreboard(game, act))),
    };
  }

  // The answer is showing. Who had it?
  const right = new Set(game.picked === question.a ? [game.turn] : []);
  const next = h('button.primary.big', { type: 'button', onclick: () => act.score([...right]) }, 'Next');
  const label2 = () => { next.textContent = right.size ? 'Give the points' : 'Nobody had it'; };
  label2();
  const tick = (index, points) => {
    const one = game.teams[index];
    return h('label.had-it', { 'data-team': one.color },
      h('input', { type: 'checkbox', checked: right.has(index), onchange: (event) => { if (event.target.checked) right.add(index); else right.delete(index); label2(); } }),
      h('span.had-box', icon('check')), h('span.had-name', one.name), h('span.had-points', `+${points}`));
  };
  return {
    title: 'The answer',
    node: h('div.screen.playing.wide', { 'data-team': team.color }, bar, h('main.reveal',
      plate({ label: 'Answer' },
        h('p.plate-label', label),
        h('h1.asked', question.passage ? [question.q, ' ', `“${question.passage.replace('____', '…')}”`] : question.q),
        answerBlock(question),
        game.choices && choiceList({ choices: game.choices, onPick: () => {}, answer: question.a, picked: game.picked })),
      h('fieldset.who-had', h('legend', { tabindex: '-1' }, 'Who had it right?'),
        [game.turn, ...game.teams.map((_, index) => index).filter((index) => index !== game.turn)].map((index) => tick(index, worth(game, index))),
        next))),
    focusSelector: 'legend',
  };
}

function teamsEnd({ game, act, go }) {
  const places = standings(game);
  const winners = places.filter((team) => team.place === 1);
  const asked = game.log.map((one) => ({ ...one, question: byId(one.id) }));
  const missed = asked.filter((one) => !one.right.includes(one.team)).map((one) => one.question);
  const known = asked.filter((one) => one.right.includes(one.team)).map((one) => one.question);
  const headline = winners.length === places.length ? 'It’s a tie' : winners.length > 1 ? `${listOf(winners.map((team) => team.name))} share first place` : `${winners[0].name} wins`;
  return {
    title: headline,
    node: h('div.screen.wide', topBar({ onBack: () => go('home') }), h('main.end.team-end',
      h('h1.score', { tabindex: '-1' }, headline),
      h('div.end-first', h('ol.standings', places.map((team) => h('li', { 'data-team': team.color }, h('span.place', String(team.place)), h('span.standing-name', team.name), h('span.standing-points', String(team.score))))),
      h('div.actions', h('button.primary.big', { type: 'button', onclick: act.again }, 'Play again'), h('button.secondary.big', { type: 'button', onclick: () => go('teams-setup') }, 'Change the teams'))),
      h('div.end-verses',
        missed.length > 0 && h('section', h('h2', 'Read about these together'), verseList(missed)),
        known.length > 0 && h('details.known', { open: missed.length === 0 }, h('summary', 'The ones you knew'), verseList(known))))),
  };
}

/** A small window for putting a score right. */
export function scoreDialog({ game, index, act }) {
  const team = game.teams[index];
  const points = h('strong.dialog-points', String(team.score));
  let change = 0;
  const step = (by) => { change = Math.max(-team.score, change + by); points.textContent = String(team.score + change); };
  const dialog = h('dialog.score-dialog', { 'aria-label': `Change ${team.name}’s score`, 'data-team': team.color, onclose: () => { dialog.remove(); if (change) act.fix(index, change); } },
    h('h2', team.name),
    h('div.dialog-row', h('button.secondary', { type: 'button', onclick: () => step(-10), 'aria-label': 'Take away 10' }, '−10'), points, h('button.secondary', { type: 'button', onclick: () => step(10), 'aria-label': 'Add 10' }, '+10')),
    h('button.primary', { type: 'button', onclick: () => dialog.close() }, 'Done'));
  return dialog;
}
