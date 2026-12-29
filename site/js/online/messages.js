// Codes, links, and what the devices in a game send each other. Everything that arrives is
// checked here before the game looks at it, since anyone could send anything.

import { WHO } from '../pick.js';

/** Goes up when an older copy of the page couldn't play with a newer one. */
export const PROTOCOL = 1;

/** Letters and digits that can't be mistaken for each other when read aloud or typed. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;
export const NAME_LENGTH = 16;

export function newCode() {
  return Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), (number) => ALPHABET[number % ALPHABET.length]).join('');
}

/** Tells one device from another, so that a player who drops out gets their own place back. */
export function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const isCode = (code) => typeof code === 'string' && code.length === CODE_LENGTH && [...code].every((letter) => ALPHABET.includes(letter));

/** Reads a code however it was typed, or out of a whole link. Null if there is none in it. */
export function readCode(typed) {
  const linked = /[?&]join=([^&#\s]+)/.exec(typed);
  const code = [...(linked ? linked[1] : typed).toUpperCase()].filter((letter) => /[A-Z0-9]/.test(letter)).join('');
  return isCode(code) ? code : null;
}

export function joinLink(code, here) {
  const url = new URL(here);
  url.search = `?join=${code}`;
  url.hash = '';
  return url.toString();
}

export const cleanName = (name) => (typeof name === 'string' ? [...name.replace(/[\s\p{C}]+/gu, ' ').trim()].slice(0, NAME_LENGTH).join('').trim() : '');

const text = (value, length) => (typeof value === 'string' ? value.slice(0, length) : null);
const whole = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a player's device can say. Null for anything else. */
export function readFromPlayer(raw) {
  if (!isObject(raw)) return null;
  switch (raw.t) {
    case 'hello': {
      const token = text(raw.token, 64);
      if (!token || token.length < 8) return null;
      return { t: 'hello', v: whole(raw.v), token, name: cleanName(raw.name), who: Object.hasOwn(WHO, raw.who) ? raw.who : 'mixed', here: raw.here !== false };
    }
    case 'beat': return { t: 'beat', here: raw.here !== false, have: whole(raw.have) };
    case 'answer': return {
      t: 'answer', deal: whole(raw.deal), right: raw.right === true, helped: raw.helped === true,
      said: text(raw.said, 80), how: text(raw.how, 20),
    };
    case 'ready': return { t: 'ready', deal: whole(raw.deal) };
    case 'leave': return { t: 'leave' };
    default: return null;
  }
}

const REASONS = ['closed', 'removed', 'full', 'version'];

/** What the device that runs the game can say. Null for anything else. */
export function readFromHost(raw) {
  if (!isObject(raw)) return null;
  if (raw.t === 'beat') return { t: 'beat', here: raw.here !== false };
  if (raw.t === 'who') return { t: 'who' };
  if (raw.t === 'bye') return { t: 'bye', why: REASONS.includes(raw.why) ? raw.why : 'closed' };
  if (raw.t !== 'view' || raw.v !== PROTOCOL || !isObject(raw.me) || !Array.isArray(raw.players)) return null;
  if (!['lobby', 'ask', 'scores', 'end'].includes(raw.phase)) return null;
  const { question } = raw;
  if (raw.phase === 'ask' && !question) return null;
  // The question brings its own link, which has to be an ordinary one.
  if (question && !(typeof question.q === 'string' && typeof question.a === 'string' && Array.isArray(question.wrong) && (!question.source || /^https:\/\//.test(question.source.url)))) return null;
  return raw;
}
