// Pieces that more than one screen uses.
import { h, icon } from '../dom.js';
import { chapterOf, linkFor } from '../refs.js';
import { TOPICS } from '../../questions/index.js';

export const NAME = 'Search Diligently';
export const REPO = 'https://github.com/bell-kevin/search-diligently';

export const topicOf = (question) => TOPICS.find((topic) => topic.id === question.topic);

/** The gold plate with its three rings. Everything a player reads and answers sits on it. */
export function plate({ turned = false, label, ...props }, ...children) {
  return h(turned ? 'section.plate.turned' : 'section.plate', { 'aria-label': label, ...props },
    h('div.rings', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('div.plate-face', children));
}

export function topBar({ onBack, backLabel = 'Home', middle = null, actions = [] }) {
  return h('header.top',
    h('button.quiet', { type: 'button', onclick: onBack }, icon('back'), h('span', backLabel)),
    middle && h('div.top-middle', middle),
    h('div.top-actions', actions));
}

export function fullScreenButton() {
  if (!document.fullscreenEnabled) return null;
  return h('button.quiet.icon-only', {
    type: 'button', 'aria-label': 'Full screen', title: 'Full screen',
    onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {})),
  }, icon('full'));
}

/** The question itself, with the passage when there is one. */
export function questionText(question) {
  const long = (question.passage || question.q).length;
  const size = long > 120 ? 'long' : long > 60 ? 'middle' : 'short';
  if (!question.passage) return h('h1.question', { 'data-size': size, tabindex: '-1' }, question.q);
  const parts = question.passage.split('____');
  return [
    h('h1.question.small', { tabindex: '-1' }, question.q),
    h('blockquote.passage', { 'data-size': size },
      parts.length === 1 ? `“${question.passage}”` : ['“', parts[0], h('span.blank', { role: 'img', 'aria-label': 'blank' }), parts[1], '”']),
  ];
}

export function whereToLook(question) {
  if (question.ref) return `Look in ${chapterOf(question.ref)}.`;
  return `The answer is in “${question.source.label}.”`;
}

function sourceLink(question) {
  if (!question.ref) return h('a.verse-link', { href: question.source.url, target: '_blank', rel: 'noopener' }, question.source.label, icon('out'));
  return h('a.verse-link', { href: linkFor(question.ref), target: '_blank', rel: 'noopener' }, question.ref, icon('out'));
}

/** The answer, the words that prove it, and where they are. */
export function answerBlock(question) {
  const filled = question.passage && question.passage.includes('____') && question.passage.split('____');
  return h('div.answer',
    h('p.answer-text', question.a),
    filled && h('blockquote.quote', '“', filled[0], h('mark', question.a), filled[1], '”'),
    question.quote && h('blockquote.quote', `“${question.quote}”`),
    h('p.source', sourceLink(question)),
    question.note && h('p.note', question.note),
    question.topic === 'heartland' && h('p.note.theory', 'This is one theory. The Book of Mormon names no modern places, and the Church doesn’t take a position on where its events happened.',
      question.ref && question.source && [' ', h('a', { href: question.source.url, target: '_blank', rel: 'noopener' }, 'Where this comes from'), '.']));
}

/** choices: strings; onPick(choice); after the answer is known, marks show it. */
export function choiceList({ choices, onPick, answer = null, picked = null }) {
  return h('ol.choices', choices.map((choice, index) => {
    const state = answer === null ? '' : choice === answer ? 'right' : choice === picked ? 'wrong' : 'other';
    return h('li', h('button.choice', {
      type: 'button', 'data-state': state || undefined, disabled: answer !== null, 'data-key': String(index + 1), onclick: () => onPick(choice),
    }, h('span.key', { 'aria-hidden': 'true' }, String.fromCharCode(65 + index)), h('span', choice),
    state === 'right' && h('span.sr', ' (right answer)'), state === 'wrong' && h('span.sr', ' (your answer)')));
  }));
}

/** A question, its answer and where to read about it, in two lines. */
export function verse(question) {
  return [
    h('p.verses-q', question.passage ? `“${question.passage.replace('____', '…')}”` : question.q),
    h('p.verses-a', h('strong', question.a), ' ', sourceLink(question)),
  ];
}

/** The list at the end of a game. */
export const verseList = (questions) => h('ul.verses', questions.map((question) => h('li', verse(question))));

export function reportLink(question) {
  const title = `Question ${question.id}: ${question.passage ? question.passage.slice(0, 80) : question.q}`;
  const body = `**Question:** ${question.q}\n**Answer in the game:** ${question.a}\n**Source:** ${question.ref || question.source.label}\n\nWhat is wrong with it?\n`;
  return h('a', { href: `${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`, target: '_blank', rel: 'noopener' }, 'Report a mistake');
}

/** A row of buttons where one is on. */
export function segment({ label, options, value, onChange, hint }) {
  const name = `seg-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return h('fieldset.segment', h('legend', label),
    h('div.segment-row', options.map((option) => h('label', h('input', { type: 'radio', name, value: String(option.value), checked: option.value === value, onchange: () => onChange(option.value) }), h('span', option.name)))),
    hint && h('p.hint', hint));
}

/** A clock that runs down. end: the time it reaches zero. */
export function clock(seconds, end) {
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
