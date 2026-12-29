import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS } from '../site/questions/index.js';
import { buildLexicon, checkAnswer, distance, toDate, toNumber } from '../site/js/answers.js';
import { linkFor, parseRef } from '../site/js/refs.js';

const lexicon = buildLexicon(QUESTIONS);
const by = (id) => QUESTIONS.find((question) => question.id === id);
const verdict = (id, typed) => checkAnswer(by(id), typed, lexicon).verdict;
const all = (id, expected, answers) => { for (const typed of answers) assert.equal(verdict(id, typed), expected, `${id}: “${typed}” for “${by(id).a}”`); };

test('titles, filler words and capitals don’t matter', () => {
  all('n06', 'right', ['Captain Moroni', 'moroni', 'MORONI', 'I think it was Moroni', 'captain moroni!', 'Moroni.']);
  all('p25', 'right', ['Benjamin', 'king benjamin', 'It’s King Benjamin', "it's benjamin", 'who is king benjamin?']);
  all('l05', 'right', ['Jershon', 'the land of Jershon', 'land of jershon']);
  all('l07', 'right', ['Lemuel', 'valley of lemuel']);
  all('l09', 'right', ['waters of Mormon', 'Mormon']);
});

test('small spelling slips count', () => {
  all('n09', 'right', ['Zerahemna', 'zarahemnah', 'Zerahemneh']);
  all('n04', 'right', ['Korihar', 'Korrihor']);
  all('n36', 'right', ['Gidgidoni', 'gidgidonni']);
  all('t17', 'right', ['Rameumpton', 'ramiumptom']);
  all('p13', 'right', ['Amon', 'Ammmon']);
  all('p20', 'right', ['Ethar']);
});

test('one real name is never a misspelling of another', () => {
  all('n42', 'wrong', ['Omer', 'Omner']);
  all('n32', 'wrong', ['Emer', 'Omner']);
  all('n16', 'wrong', ['Cezoram', 'Seantum']);
  all('p10', 'wrong', ['Jarom', 'Enos']);
  all('n40', 'close', ['Jared']);
  all('l25', 'wrong', ['Lemuel']);
  all('p19', 'wrong', ['Moroni']);
});

test('a short name that could mean two people gets a question back', () => {
  all('p17', 'close', ['Jared']);
  all('p17', 'right', ['brother of jared', 'the brother of Jared', "Jared's brother", 'Jareds brother', 'Mahonri Moriancumer']);
  all('n15', 'close', ['Lamoni', 'King Lamoni']);
  all('n15', 'right', ["Lamoni's father", 'Lamonis father', 'the father of Lamoni', "king lamoni's father"]);
});

test('relatives of the right person are not the right person', () => {
  all('n43', 'wrong', ["Lamoni's father", 'the father of Lamoni']);
  all('p20', 'wrong', ['the son of Ether']);
  all('p13', 'right', ['Ammon the son of Mosiah']);
});

test('naming two people to be safe doesn’t work', () => {
  all('p13', 'wrong', ['Ammon or Aaron', 'Aaron and Ammon']);
});

test('pairs can come in any order', () => {
  all('n02', 'right', ['Lemuel and Laman', 'laman & lemuel', 'Laman, Lemuel']);
  all('n02', 'wrong', ['Laman', 'Laman and Sam']);
  all('h28', 'right', ['John, Peter and James', 'Peter James and John']);
  all('t21', 'right', ['cumoms and cureloms', 'curelom and cumom']);
});

test('references can be written many ways', () => {
  all('c05', 'right', ['2 Nephi 2:25', '2nd Nephi 2:25', 'second nephi chapter 2 verse 25', '2 ne. 2:25', '2nephi 2 25', 'II Nephi 2:25']);
  all('c05', 'close', ['2 Nephi 2', '2 Nephi']);
  all('c05', 'wrong', ['1 Nephi 2:25', '2 Nephi 2:24', 'joy']);
  all('c19', 'right', ['Alma 32', 'alma chapter 32', 'Alma 32:28', 'Alma 32-33']);
  all('c19', 'close', ['Alma']);
  all('c01', 'right', ['1 Nephi', 'First Nephi', '1st Nephi', 'the book of 1 Nephi', '1 Nephi 1']);
  all('c01', 'wrong', ['2 Nephi', 'Nephi']);
  all('h34', 'right', ['D&C 89', 'section 89', 'Doctrine and Covenants 89', '89', 'd & c 89']);
  all('h34', 'wrong', ['88', 'section 76']);
});

test('numbers and dates can be written many ways', () => {
  all('t08', 'right', ['2000', '2,000', 'two thousand', '2000 men']);
  all('t08', 'wrong', ['200', '20,000', 'many']);
  all('t01', 'right', ['16', 'sixteen', 'sixteen stones']);
  all('t28', 'right', ['ten thousand', '10000']);
  all('t22', 'right', ['204', 'about 200', 'two hundred and four']);
  all('h04', 'right', ['April 6, 1830', 'Apr 6 1830', '6 April 1830', '4/6/1830', 'april 6th, 1830']);
  all('h04', 'wrong', ['April 7, 1830', 'April 6, 1820']);
  all('h04', 'close', ['1830']);
});

test('missing words in a verse', () => {
  all('f01', 'right', ['go and do', 'Go & do']);
  all('f02', 'right', ['your God', 'God']);
  all('f12', 'right', ['word of Christ', 'words of christ']);
  all('f03', 'wrong', ['toy', 'fun']);
});

test('an empty answer never counts against anyone', () => {
  for (const typed of ['', '   ', '?!']) assert.equal(verdict('p01', typed), 'close');
});

test('helpers', () => {
  assert.equal(distance('ammon', 'amnon'), 1);
  assert.equal(distance('ether', 'ehter'), 1);
  assert.equal(toNumber('two thousand and sixty'), 2060);
  assert.equal(toNumber('Alma'), null);
  assert.equal(toDate('March 27, 1836'), '1836-3-27');
  assert.deepEqual(parseRef('Words of Mormon 1:3'), { book: 'Words of Mormon', chapter: 1, verse: 3 });
  assert.equal(parseRef('Captain Moroni'), null);
  assert.equal(linkFor('Alma 32:21'), 'https://www.churchofjesuschrist.org/study/scriptures/bofm/alma/32?lang=eng&id=p21#p21');
  assert.equal(linkFor('Joseph Smith History 1:14'), 'https://www.churchofjesuschrist.org/study/scriptures/pgp/js-h/1?lang=eng&id=p14#p14');
});
