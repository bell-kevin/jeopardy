import prophets from './prophets.js';
import people from './people.js';
import places from './places.js';
import verses from './verses.js';
import said from './said.js';
import finish from './finish.js';
import things from './things.js';
import history from './history.js';
import heartland from './heartland.js';

/** The topics, in the order they are listed. "off" topics have to be turned on. */
export const TOPICS = [
  { id: 'people', name: 'People', about: 'Kings, captains, families and a few villains', questions: people },
  { id: 'prophets', name: 'Prophets', about: 'Who taught, warned, wrote and saw', questions: prophets },
  { id: 'places', name: 'Places', about: 'Lands, cities, hills and waters named in the text', questions: places },
  { id: 'things', name: 'Things and numbers', about: 'Swords, stones, barges and how many', questions: things },
  { id: 'said', name: 'Who said it?', about: 'Hear the words, name the speaker', questions: said },
  { id: 'finish', name: 'Finish the verse', about: 'Fill in the missing words', questions: finish },
  { id: 'verses', name: 'Chapter and verse', about: 'Find the book, the chapter or the verse', questions: verses },
  { id: 'history', name: 'Church history', about: 'The early days of the restored Church', questions: history },
  { id: 'heartland', name: 'Heartland model', about: 'One theory of where it all happened', questions: heartland, off: true },
];

/** Every question, with its topic on it and the wording filled in for the two verse games. */
export const QUESTIONS = TOPICS.flatMap((topic) => topic.questions.map((question) => ({
  ...question,
  topic: topic.id,
  q: question.q || (topic.id === 'said' ? 'Who said this?' : 'What are the missing words?'),
})));
