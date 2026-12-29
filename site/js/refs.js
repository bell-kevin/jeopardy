// Scripture references: reading them, writing them, and linking to the Church's own site.

const BOOKS = [
  ['1 Nephi', 'bofm/1-ne', ['1 ne', '1 nephi', 'first nephi', '1st nephi', 'i nephi']],
  ['2 Nephi', 'bofm/2-ne', ['2 ne', '2 nephi', 'second nephi', '2nd nephi', 'ii nephi']],
  ['Jacob', 'bofm/jacob', ['jacob']],
  ['Enos', 'bofm/enos', ['enos']],
  ['Jarom', 'bofm/jarom', ['jarom']],
  ['Omni', 'bofm/omni', ['omni']],
  ['Words of Mormon', 'bofm/w-of-m', ['words of mormon', 'w of m']],
  ['Mosiah', 'bofm/mosiah', ['mosiah']],
  ['Alma', 'bofm/alma', ['alma']],
  ['Helaman', 'bofm/hel', ['helaman', 'hel']],
  ['3 Nephi', 'bofm/3-ne', ['3 ne', '3 nephi', 'third nephi', '3rd nephi', 'iii nephi']],
  ['4 Nephi', 'bofm/4-ne', ['4 ne', '4 nephi', 'fourth nephi', '4th nephi', 'iv nephi']],
  ['Mormon', 'bofm/morm', ['mormon', 'morm']],
  ['Ether', 'bofm/ether', ['ether']],
  ['Moroni', 'bofm/moro', ['moroni', 'moro']],
  ['D&C', 'dc-testament/dc', ['d&c', 'dc', 'd and c', 'd & c', 'doctrine and covenants', 'doctrine & covenants', 'section', 'doctrine and covenants section', 'd&c section', 'dc section']],
  ['Joseph Smith History', 'pgp/js-h', ['joseph smith history', 'js-h', 'js h']],
  ['Articles of Faith', 'pgp/a-of-f', ['articles of faith', 'a of f']],
  ['Official Declaration', 'dc-testament/od', ['official declaration', 'od']],
];

/** The fifteen books of the Book of Mormon, in order. */
export const BOOK_NAMES = BOOKS.slice(0, 15).map(([name]) => name);

const BY_ALIAS = new Map(BOOKS.flatMap(([name, , aliases]) => aliases.map((alias) => [alias, name])));
const PATHS = new Map(BOOKS.map(([name, path]) => [name, path]));

/**
 * Reads "Alma 32", "2nd Nephi 2:25", "alma chapter 32 verse 21" or "3 Nephi 12-14".
 * @returns {{book: string, chapter: number|null, verse: number|null}|null}
 */
export function parseRef(text) {
  const clean = String(text)
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/[.,]/g, ' ')
    .replace(/\b(chapter|chapters|chap|ch)\b/g, ' ')
    .replace(/\b(verse|verses|vs|v)\b/g, ':')
    .replace(/^\s*(the\s+)?book\s+of\s+/, '')
    .replace(/\s*:\s*/g, ':')
    .replace(/\s+/g, ' ')
    .trim();
  const match = clean.match(/^(.*?[a-z&])\s*(?:(\d+)(?:\s*-\s*\d+)?(?:(?::|\s)(\d+)(?:\s*-\s*\d+)?)?)?$/);
  if (!match) return null;
  const alias = match[1].replace(/^(\d)(?=[a-z])/, '$1 ').replace(/^(\d) (st|nd|rd|th) /, '$1$2 ').trim();
  const book = BY_ALIAS.get(alias);
  if (!book) return null;
  return { book, chapter: match[2] ? Number(match[2]) : null, verse: match[3] ? Number(match[3]) : null };
}

/** The book a question belongs to, or null when its source isn't in the Book of Mormon. */
export function bookOf(question) {
  const ref = question.ref && parseRef(question.ref);
  return ref && BOOK_NAMES.includes(ref.book) ? ref.book : null;
}

/** A link to the passage on the Church's own site, which has today's edition. */
export function linkFor(reference) {
  const ref = parseRef(reference);
  if (!ref || !ref.chapter) return null;
  const base = `https://www.churchofjesuschrist.org/study/scriptures/${PATHS.get(ref.book)}/${ref.chapter}?lang=eng`;
  return ref.verse ? `${base}&id=p${ref.verse}#p${ref.verse}` : base;
}

/** "Alma 32:21" becomes "Alma 32", which is what the hint shows. */
export function chapterOf(reference) {
  const ref = parseRef(reference);
  return ref && ref.chapter ? `${ref.book} ${ref.chapter}` : reference;
}
