import { h, plural } from '../dom.js';
import { QUESTIONS, TOPICS } from '../../questions/index.js';
import { BOOK_NAMES, bookOf } from '../refs.js';
import { LEVEL_NAMES } from '../pick.js';
import { normalize } from '../answers.js';
import { answerBlock, reportLink, topBar, topicOf } from './parts.js';

export function browseView({ go }) {
  const filter = { topic: '', book: '', text: '' };
  const list = h('ul.browse-list');
  const count = h('p.hint', { role: 'status' });
  const openAll = h('input', { type: 'checkbox', onchange: () => draw() });

  function draw() {
    const words = normalize(filter.text);
    const found = QUESTIONS.filter((question) => (!filter.topic || question.topic === filter.topic)
      && (!filter.book || bookOf(question) === filter.book)
      && (!words || normalize([question.q, question.passage, question.a, question.ref, question.note].join(' ')).includes(words)));
    count.textContent = plural(found.length, 'question');
    list.replaceChildren(...found.map((question) => h('li', h('details', { open: openAll.checked },
      h('summary', h('span.browse-q', question.passage ? [question.q, ' ', `“${question.passage.replace('____', '…')}”`] : question.q),
        h('span.browse-meta', `${topicOf(question).name} · ${LEVEL_NAMES[question.level]}`)),
      answerBlock(question), h('p.report', reportLink(question))))));
  }

  const select = (label, options, onChange) => h('label.field', h('span', label), h('select', { onchange: (event) => { onChange(event.target.value); draw(); } }, options.map(([value, name]) => h('option', { value }, name))));
  const node = h('div.screen', topBar({ onBack: () => go('home') }), h('main.browse',
    h('h1', { tabindex: '-1' }, 'All the questions'),
    h('p.lead', 'For getting a lesson ready, or for checking us. Tap a question to see its answer and verse.'),
    h('div.filters',
      select('Topic', [['', 'All topics'], ...TOPICS.map((topic) => [topic.id, topic.name])], (value) => { filter.topic = value; }),
      select('Book', [['', 'All books'], ...BOOK_NAMES.map((book) => [book, book])], (value) => { filter.book = value; }),
      h('label.field', h('span', 'Find'), h('input', { type: 'search', autocomplete: 'off', oninput: (event) => { filter.text = event.target.value; draw(); } })),
      h('label.check', openAll, h('span', 'Show the answers'))),
    count, list));
  draw();
  return { title: 'All the questions', node };
}
