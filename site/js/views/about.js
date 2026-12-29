import { h } from '../dom.js';
import { QUESTIONS } from '../../questions/index.js';
import * as store from '../store.js';
import { REPO, topBar } from './parts.js';

const count = (topic) => QUESTIONS.filter((question) => question.topic === topic).length;
const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

export function aboutView({ go }) {
  const forget = h('button.secondary', { type: 'button', onclick: () => { store.forgetAll(); forget.replaceWith(h('p', { role: 'status' }, 'Done. This device has forgotten your games.')); } }, 'Forget my games on this device');
  return {
    title: 'About the game',
    node: h('div.screen', topBar({ onBack: () => go('home') }), h('main.about',
      h('h1', { tabindex: '-1' }, 'About the game'),
      h('p', 'The name comes from the Savior’s words in 3 Nephi 23:1: “ye search these things diligently.”'),
      h('h2', 'Where the questions come from'),
      h('p', `Of the ${QUESTIONS.length} questions, ${QUESTIONS.length - count('history') - count('heartland')} are on the Book of Mormon, ${count('history')} on Church history and ${count('heartland')} on the Heartland model. Every one names a verse, or a page on the Church’s own site. The quoted words are from the 1840 edition of the Book of Mormon, which is in the public domain, and only where today’s edition has the same words. Links open today’s edition.`),
      h('p', 'Did you find a mistake? Open ', h('button.link', { type: 'button', onclick: () => go('questions') }, 'the list of questions'), ', find it, and tap “Report a mistake.”'),
      h('h2', 'Places on a map'),
      h('p', 'The Places questions use only what the text says. Where the events happened in today’s world isn’t in the text, and ', out('https://www.churchofjesuschrist.org/study/manual/gospel-topics/book-of-mormon-geography?lang=eng', 'the Church doesn’t take a position on it'), '. The Heartland model is one theory, so it has a topic of its own that you have to turn on.'),
      h('h2', 'Your privacy'),
      h('p', 'There are no accounts, no ads and no tracking. Your level, your missed questions and a game in progress are saved on this device only.'),
      h('p', 'When you play on separate phones, a free public service called ', out('https://peerjs.com/', 'PeerJS'), ' introduces the devices to each other, and then they talk directly. Where a network doesn’t allow that, short locked messages go through public message boards, which pass them on without keeping them. The names and scores stay on the devices in the game. A game that is left open is forgotten after three hours, and each phone remembers only its own name for next time.'),
      forget,
      h('h2', 'Who made it'),
      h('p', 'Kevin Bell made it as a personal project. It isn’t an official product of The Church of Jesus Christ of Latter-day Saints, and the Church hasn’t reviewed it.'),
      h('p', 'It is free and open source under the ', out(`${REPO}/blob/main/LICENSE`, 'GNU AGPL, version 3'), '. The ', out(REPO, 'source code'), ' is on GitHub. The typefaces are Marcellus and Atkinson Hyperlegible Next, both under the SIL Open Font License.'))),
  };
}
