import { h, plural } from '../dom.js';
import { QUESTIONS } from '../../questions/index.js';
import { buildLexicon, checkAnswer } from '../answers.js';
import { LEVEL_NAMES } from '../pick.js';
import { answerBlock, choiceList, plate, questionText, topBar, topicOf, verseList, whereToLook } from './parts.js';

const lexicon = buildLexicon(QUESTIONS);
const byId = (id) => QUESTIONS.find((question) => question.id === id);

function progress(game) {
  const dots = Array.from({ length: game.total }, (_, index) => {
    const done = game.asked[index];
    const state = done ? (done.right ? 'right' : 'wrong') : index === game.asked.length ? 'now' : 'next';
    return h('i', { 'data-state': state });
  });
  const number = Math.min(game.asked.length + (game.phase === 'ask' ? 1 : 0), game.total);
  return h('div.progress', { role: 'img', 'aria-label': `Question ${number} of ${game.total}, ${game.asked.filter((one) => one.right).length} right so far` }, dots);
}

export function soloView({ game, act, go }) {
  if (game.phase === 'end') return soloEnd({ game, act, go });
  const question = byId(game.question);
  const label = [topicOf(question).name, game.settings.review ? null : LEVEL_NAMES[question.level]].filter(Boolean).join(' · ');
  const bar = topBar({ onBack: () => go('home'), middle: progress(game) });

  if (game.phase === 'reveal') {
    const last = game.asked.at(-1);
    const verdict = last.right
      ? { counted: 'Counted as right', spelling: 'Right, with a small spelling slip', exact: 'Right' }[game.how] || 'Right'
      : game.picked === null ? 'Skipped' : 'Not this time';
    const next = h('button.primary.big', { type: 'button', onclick: act.next }, game.asked.length >= game.total ? 'See how you did' : 'Next question');
    return {
      title: verdict, focus: next,
      node: h('div.screen.playing', bar, h('main',
        plate({ label: 'Answer' },
          h('p.plate-label', label),
          h('h1.asked', question.passage ? [question.q, ' ', `“${question.passage.replace('____', '…')}”`] : question.q),
          h('p.verdict', { role: 'status', 'data-right': last.right ? 'yes' : 'no' }, verdict),
          !last.right && game.picked !== null && h('p.you-said', 'You said ', h('em', game.picked)),
          answerBlock(question)),
        h('div.actions', next,
          !last.right && game.picked !== null && !game.choices && h('button.secondary', { type: 'button', onclick: act.countIt }, 'My answer means the same')))),
    };
  }

  const reply = h('p.reply', { role: 'status' });
  const input = !game.choices && h('input', { type: 'text', id: 'answer', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go' });
  const submit = (event) => {
    event.preventDefault();
    const result = checkAnswer(question, input.value, lexicon);
    if (result.verdict === 'close') {
      reply.textContent = result.ask;
      input.focus();
      return;
    }
    act.answer({ right: result.verdict === 'right', picked: input.value.trim(), how: result.how });
  };
  return {
    title: question.q, focus: input || undefined,
    node: h('div.screen.playing', bar, h('main',
      plate({ turned: true, label: 'Question' },
        h('p.plate-label', label),
        questionText(question),
        game.where && h('p.where', whereToLook(question)),
        game.choices
          ? choiceList({ choices: game.choices, onPick: (choice) => act.answer({ right: choice === question.a, picked: choice, how: 'exact' }) })
          : h('form.typed', { onsubmit: submit },
            h('label', { for: 'answer' }, 'Your answer'),
            h('div.typed-row', input, h('button.on-plate', { type: 'submit' }, 'Answer')),
            reply)),
      h('div.actions',
        !game.where && h('button.secondary', { type: 'button', onclick: () => act.help('where') }, 'Where to look'),
        !game.choices && h('button.secondary', { type: 'button', onclick: () => act.help('choices') }, 'Show four choices'),
        h('button.quiet', { type: 'button', onclick: () => act.answer({ right: false, picked: null }) }, 'Skip')))),
  };
}

function soloEnd({ game, act, go }) {
  const right = game.asked.filter((one) => one.right).length;
  const missed = game.asked.filter((one) => !one.right).map((one) => byId(one.id));
  const share = right / (game.asked.length || 1);
  const line = share === 1 ? 'Every one of them. Well done.' : share >= 0.7 ? 'That was a strong game.' : share >= 0.4 ? 'A good start, with something to read next.' : 'Now you know where to read next.';
  const again = h('button.primary.big', { type: 'button', onclick: act.again }, game.settings.review ? 'Go over what is left' : 'Play again');
  return {
    title: `${right} of ${game.asked.length}`,
    node: h('div.screen', topBar({ onBack: () => go('home') }), h('main.end',
      h('h1.score', { tabindex: '-1' }, `${right} of ${game.asked.length}`),
      h('p.lead', line),
      !game.settings.review && h('p.level-now', 'You are now at the level ', h('strong', LEVEL_NAMES[game.level]), '.'),
      h('div.actions', (!game.settings.review || missed.length > 0) && again,
        game.settings.review ? h('button.secondary.big', { type: 'button', onclick: () => go('home') }, 'Done') : h('button.secondary.big', { type: 'button', onclick: () => go('solo-setup') }, 'Change the settings')),
      missed.length > 0 && h('section', h('h2', plural(missed.length, 'answer to read about', 'answers to read about')), verseList(missed),
        h('p.hint', 'These are saved on this device under “Go over what you missed.” One leaves the list when you get it right.')))),
  };
}
