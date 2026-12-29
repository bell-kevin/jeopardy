// The backup way from one device to another, for when two can't reach each other directly.
// That's common when one is on mobile data, or on a school's or church's Wi-Fi.
//
// Messages go through public Nostr relays: small message boards that anyone may use without an
// account, run by many different people. Each message is encrypted with a key made from the game's
// code, and marked as one that the boards pass on but don't keep. Several boards carry each
// message, so one that's down doesn't matter. https://github.com/nostr-protocol/nips/blob/master/01.md
//
// (The usual answer to this is a TURN relay, but the free one that needs no account no longer
// answered when this was written, in December 2026.)
//
// This started out in Connect 4 (https://github.com/bell-kevin/connect4game).

export const BOARDS = ['wss://relay.primal.net', 'wss://relay.snort.social', 'wss://nos.lol', 'wss://offchain.pub', 'wss://relay.nostr.net'];
/** An "ephemeral" kind of message: the boards hand it on and forget it. */
const KIND = 24_818;
/** This way is slower and shared with others, so the devices speak up less often on it. */
const PACE = 2.5;
const ROUNDS = 150_000;

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const utf8 = (text) => new TextEncoder().encode(text);

/** From the code: the key that locks the messages, and the name they're left under. */
export async function keysFor(code) {
  const secret = await crypto.subtle.importKey('raw', utf8(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf8('search-diligently/1'), iterations: ROUNDS }, secret, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, topic: hex(bits.slice(32)) };
}

export async function lock(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8(JSON.stringify(value))));
  let text = '';
  for (const byte of [...iv, ...locked]) text += String.fromCharCode(byte);
  return btoa(text);
}

/** Opens a locked message, or gives null when it isn't one of this game's. */
export async function unlock(key, text) {
  try {
    if (typeof text !== 'string' || text.length > 40_000) return null;
    const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12))));
  } catch {
    return null;
  }
}

/**
 * @param {string} code
 * @param {boolean} runs true on the device that runs the game
 * @param {{ open: Function, message: Function, drop: Function, greet: Function }} events
 */
export function board(code, runs, events, addresses = BOARDS) {
  const self = runs ? 'host' : hex(crypto.getRandomValues(new Uint8Array(8)));
  const sockets = new Map();
  // The other devices heard here, and the link that stands for each.
  const links = new Map();
  const latest = new Map();
  const seen = new Set();
  let stopped = false;
  let count = 0;
  let set = null;

  const isUp = () => [...sockets.values()].some((one) => one.socket.readyState === 1);
  // Everyone listens under a name of their own, so a player's phone isn't sent what's meant for the others.
  const place = (to) => `${set.topic}${to === 'host' ? '' : to === '*' ? '-all' : `-${to}`}`;

  /** Leaves a message for one device. With no message, it only says that this one is here. */
  const post = async (to, message) => {
    if (!set || stopped) return;
    count = Math.max(count + 1, Date.now());
    const text = await set.sign(place(to), await lock(set.key, { to, from: self, n: count, ...(message ? { m: message } : {}) }));
    for (const { socket } of sockets.values()) if (socket.readyState === 1) socket.send(text);
  };

  const linkTo = (them) => {
    const link = {
      pace: PACE,
      send: (message) => { post(them, message).catch(() => {}); },
      close: () => {
        if (links.get(them) !== link) return;
        links.delete(them);
        events.drop(link);
      },
    };
    links.set(them, link);
    events.open(link);
    return link;
  };

  const hello = () => {
    if (runs) { post('*').catch(() => {}); return; }
    const link = links.get('host');
    if (link) events.greet(link);
    else linkTo('host');
  };

  const read = async (data) => {
    let parts;
    try { parts = JSON.parse(data); } catch { return; }
    if (!Array.isArray(parts) || parts[0] !== 'EVENT' || !set) return;
    const id = parts[2]?.id;
    if (typeof id !== 'string' || seen.has(id)) return;
    seen.add(id);
    if (seen.size > 2000) for (const old of [...seen].slice(0, 1000)) seen.delete(old);

    const letter = await unlock(set.key, parts[2].content);
    if (stopped || !letter || typeof letter.from !== 'string' || typeof letter.n !== 'number' || letter.from === self) return;
    if ((letter.to !== self && letter.to !== '*') || runs === (letter.from === 'host') || letter.n <= (latest.get(letter.from) || 0)) return;
    latest.set(letter.from, letter.n);
    if (letter.m === undefined) hello();
    else events.message(links.get(letter.from) || linkTo(letter.from), letter.m);
  };

  const connect = (address, fails = 0) => {
    if (stopped || !set) return;
    const socket = new WebSocket(address);
    const entry = { socket, fails: fails + 1, retryAt: Date.now() + Math.min(2000 * 2 ** fails, 60_000) };
    sockets.set(address, entry);
    socket.onopen = () => {
      if (stopped || sockets.get(address) !== entry) { socket.close(); return; }
      entry.fails = 0;
      const places = runs ? [place('host')] : [place(self), place('*')];
      socket.send(JSON.stringify(['REQ', 'game', { kinds: [KIND], '#x': places, since: Math.floor(Date.now() / 1000) - 20 }]));
      hello();
    };
    socket.onmessage = (event) => { read(event.data); };
  };

  const begin = async () => {
    const [{ schnorr, utils }, keys] = await Promise.all([import('../vendor/secp256k1.js'), keysFor(code)]);
    // The boards want every message signed. A key made up for this visit says nothing about who it is.
    const secret = utils.randomSecretKey();
    const pubkey = hex(schnorr.getPublicKey(secret));
    const sign = async (name, content) => {
      const created_at = Math.floor(Date.now() / 1000);
      const tags = [['x', name]];
      const id = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(JSON.stringify([0, pubkey, created_at, KIND, tags, content]))));
      return JSON.stringify(['EVENT', { id: hex(id), pubkey, created_at, kind: KIND, tags, content, sig: hex(await schnorr.signAsync(id, secret)) }]);
    };
    if (stopped) return;
    set = { ...keys, sign };
    addresses.forEach((address) => connect(address));
  };
  begin().catch(() => { /* An old browser without what this needs. The direct way is all there is. */ });

  return {
    get up() { return isUp(); },
    tick() {
      if (stopped || !set) return;
      const now = Date.now();
      for (const [address, { socket, fails, retryAt }] of sockets) if (socket.readyState > 1 && now >= retryAt) connect(address, fails);
      if (!runs && isUp() && !links.has('host')) linkTo('host');
    },
    wake() {
      for (const [address, { socket }] of [...sockets]) {
        connect(address);
        socket.close();
      }
    },
    stop() {
      // Let a goodbye that's still being locked go out first.
      setTimeout(() => {
        stopped = true;
        for (const { socket } of sockets.values()) socket.close();
      }, 700);
      for (const link of [...links.values()]) link.close();
    },
  };
}
