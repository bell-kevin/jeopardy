// The direct way from one device to another, using PeerJS. Its free public server (0.peerjs.com)
// only introduces the two devices. After that they talk straight to each other over WebRTC, the way
// video calls do. When their networks don't allow that, the backup takes over (see board.js).
// Nothing to sign up for and nothing to pay.
//
// PeerJS is loaded only when someone plays on separate devices. The lessons about phones that drop
// off come from Ten Thousand (https://github.com/bell-kevin/ten-thousand) and from Connect 4
// (https://github.com/bell-kevin/connect4game).

import { newToken } from './messages.js';

/** The free server is shared by many apps, so this game's names carry a prefix. */
const PREFIX = 'search-diligently-bk-';

/** These tell a device its own public address, which the other one needs to reach it. */
export const ADDRESS_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

// What can be in the way, as the game hears it:
//   server   this device can't reach the free server (often: no internet)
//   nobody   the server doesn't know the other device at the moment
//   blocked  the server introduced them, but they can't reach each other
//   busy     the server still holds on to this device's old connection, or the code is taken
//   browser  this browser can't do it at all

const loadPeer = () => import('../vendor/peerjs.js').then(() => window.Peer);
const options = (token) => ({ debug: 0, config: { iceServers: ADDRESS_SERVERS }, ...(token ? { token } : {}) });

const linkOf = (connection) => ({
  send: (message) => { if (connection.open) connection.send(message); },
  close: () => connection.close(),
});

/** True once the line to the free server is up. */
function reachable(peer) {
  if (peer.open) return true;
  // A device that gets its old name back isn't greeted by the server, so PeerJS never says it's open.
  return !peer.disconnected && peer.socket?._socket?.readyState === 1;
}

/**
 * The device that runs the game: waits under the game's code for the others to call.
 * @param {{ open: Function, message: Function, drop: Function, trouble: (what: string|null) => void }} events
 */
export function hostLine(code, token, events) {
  let peer = null;
  let stopped = false;
  let starting = false;
  // When the present try to reach the server began, and how many have failed.
  let since = 0;
  let fails = 0;
  let busy = false;

  const begin = async () => {
    if (starting || stopped) return;
    starting = true;
    since = Date.now();
    try {
      const Peer = await loadPeer();
      if (stopped) return;
      peer?.destroy();
      const mine = new Peer(PREFIX + code, options(token));
      peer = mine;
      since = Date.now();
      mine.on('error', ({ type }) => {
        if (peer !== mine || type === 'peer-unavailable' || type === 'webrtc') return;
        busy = type === 'unavailable-id';
        if (type === 'browser-incompatible') {
          stopped = true;
          events.trouble('browser');
        } else if (!reachable(mine)) events.trouble(busy ? 'busy' : 'server');
      });
      mine.on('connection', (connection) => {
        const link = linkOf(connection);
        let opened = false;
        const gone = () => {
          if (opened) events.drop(link);
          opened = false;
        };
        connection.on('open', () => {
          if (stopped) { connection.close(); return; }
          opened = true;
          events.open(link);
        });
        connection.on('data', (raw) => { if (opened) events.message(link, raw); });
        connection.on('close', gone);
        connection.on('error', gone);
      });
    } catch {
      events.trouble('server');
    } finally {
      starting = false;
    }
  };

  /** Asks for a fresh line to the server, keeping the connections that work. */
  const refresh = () => {
    if (stopped || starting) return;
    since = Date.now();
    if (!peer || peer.destroyed) { begin(); return; }
    try {
      if (!peer.disconnected) peer.disconnect();
      peer.reconnect();
    } catch {
      begin();
    }
  };

  begin();
  return {
    tick() {
      if (stopped || starting) return;
      const waited = Date.now() - since;
      if (peer && !peer.destroyed && reachable(peer)) {
        if (waited > 1000) {
          fails = 0;
          busy = false;
          events.trouble(null);
        }
        return;
      }
      const failed = !peer || peer.destroyed || peer.disconnected;
      // Try again soon at first and then less often, and don't wait forever for an answer.
      if (waited < (failed ? (busy ? 4000 : Math.min(1000 * 2 ** fails, 10_000)) : 12_000)) return;
      fails++;
      if (!failed) events.trouble('server');
      refresh();
    },
    wake() {
      fails = 0;
      refresh();
    },
    stop() {
      stopped = true;
      const last = peer;
      // Give a goodbye a moment to go out.
      setTimeout(() => last?.destroy(), 900);
    },
  };
}

const RETRY = [300, 1000, 2000, 3000, 5000];
const HIDDEN_RETRY = 15_000;
/** With the backup at work, a direct way is only tried a few more times. */
const SOMETIME = 30_000;
const SOMETIME_TRIES = 6;
const HIDDEN_FOR = 30 * 60_000;

/** A player's device: calls the one that runs the game, and calls again whenever it stops answering. */
export function guestLine(code, events) {
  const peers = new Set();
  let stopped = false;
  let calling = false;
  let tries = 0;
  let nextTry = 0;
  let hiddenSince = 0;

  const discard = (peer) => {
    peers.delete(peer);
    setTimeout(() => peer.destroy(), 400);
  };

  const call = async () => {
    if (calling || stopped) return;
    calling = true;
    const patience = tries === 0 ? 20_000 : 15_000;
    tries++;
    let peer = null;
    let done = false;
    let introduced = false;
    /** The call is over: it got through, or here's why not. */
    const finish = (trouble) => {
      if (done) return;
      done = true;
      calling = false;
      clearTimeout(timer);
      nextTry = Date.now() + (tries > 25 ? 10_000 : RETRY[Math.min(tries - 1, RETRY.length - 1)]);
      if (stopped) return;
      events.trouble(trouble);
      if (trouble === 'browser') stopped = true;
      if (trouble !== null && peer) discard(peer);
    };
    const timer = setTimeout(() => finish(introduced ? 'blocked' : 'server'), patience);
    try {
      const Peer = await loadPeer();
      if (stopped || done) return;
      // A name of its own, so there's no need to ask the server for one first.
      const mine = new Peer(`${PREFIX}${code}-${newToken()}`, options());
      peer = mine;
      peers.add(mine);
      mine.on('open', () => {
        if (done || introduced) return;
        introduced = true;
        const connection = mine.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        const link = linkOf(connection);
        const gone = () => {
          finish('blocked');
          if (!peers.has(mine)) return;
          discard(mine);
          nextTry = 0;
          events.drop(link);
        };
        connection.on('open', () => {
          if (done || stopped) { connection.close(); return; }
          tries = 0;
          finish(null);
          events.open(link);
          // The server has done its part. Better routes may still turn up for a few seconds.
          setTimeout(() => { if (!mine.destroyed) mine.disconnect(); }, 12_000);
        });
        connection.on('data', (raw) => events.message(link, raw));
        connection.on('close', gone);
        connection.on('error', gone);
        // The path to the other side has gone quiet: call again beside it, and use whichever works.
        connection.on('iceStateChanged', (state) => { if (state === 'disconnected' && peers.has(mine)) call(); });
      });
      mine.on('error', ({ type }) => {
        if (type === 'webrtc') return;
        finish(type === 'peer-unavailable' ? 'nobody' : type === 'browser-incompatible' ? 'browser' : 'server');
      });
    } catch {
      finish('server');
    }
  };

  call();
  return {
    /** wanted: 'now' while nothing works, 'sometime' while the backup does the work, null when this way is fine. */
    tick(wanted) {
      const now = Date.now();
      const hidden = document.visibilityState !== 'visible';
      if (!hidden) hiddenSince = 0;
      else if (!hiddenSince) hiddenSince = now;
      if (!wanted || now < nextTry) return;
      if (wanted === 'sometime' && (tries >= SOMETIME_TRIES || now < nextTry + SOMETIME)) return;
      // In the background, call less often, and give up after a while. Coming back starts it again.
      if (hidden && (now - hiddenSince > HIDDEN_FOR || now < nextTry + HIDDEN_RETRY)) return;
      call();
    },
    wake() {
      tries = 0;
      nextTry = 0;
      call();
    },
    stop() {
      stopped = true;
      const all = [...peers];
      setTimeout(() => all.forEach((peer) => peer.destroy()), 900);
    },
  };
}

/** Whether the free server answers this device. */
export async function reachesServer(wait) {
  let peer = null;
  try {
    const Peer = await loadPeer();
    peer = new Peer(`${PREFIX}check-${newToken()}`, options());
    return await new Promise((resolve) => {
      setTimeout(() => resolve(false), wait);
      peer.once('open', () => resolve(true));
      peer.once('error', () => resolve(false));
    });
  } catch {
    return false;
  } finally {
    peer?.destroy();
  }
}
