// A game on separate devices as the page sees it: this device's side of the game, its connections,
// the copy kept on this device, and what the browser says about the page (put away, back again,
// on another network, open in a second tab).

import { QUESTIONS } from '../../questions/index.js';
import { poolFor } from '../pick.js';
import * as store from '../store.js';
import { board } from './board.js';
import { GuestSession } from './guest.js';
import { HostSession } from './host.js';
import { guestLine, hostLine } from './line.js';
import { newCode, newToken } from './messages.js';
import { newRoom, readRoom } from './room.js';

/** A game can be picked up again for this long after it was last open here. */
const KEEP = 3 * 60 * 60 * 1000;
/** Away from the page for at least this long: the old connection may have died without saying so. */
const AWAY = 3000;
/** Without a direct connection for this long, the backup starts, and it rests once the direct one has held up. */
const BACKUP_AFTER = 5000;
const BACKUP_REST = 20_000;

const byId = (id) => QUESTIONS.find((question) => question.id === id);

function read() {
  try {
    const kept = JSON.parse(localStorage.getItem(store.TOGETHER));
    if (!kept) return null;
    if (Math.abs(Date.now() - kept.at) > KEEP) { write(null); return null; }
    if (kept.role === 'host') return readRoom(kept.room) && kept;
    return kept.role === 'guest' && kept.seat?.code && kept.seat?.token ? kept : null;
  } catch {
    return null;
  }
}

function write(value) {
  try {
    if (value) localStorage.setItem(store.TOGETHER, JSON.stringify({ ...value, at: Date.now() }));
    else localStorage.removeItem(store.TOGETHER);
  } catch { /* Private windows can refuse. The game works until the page is closed. */ }
}

let game = null;

/** The game this page is in, if any. */
export const current = () => game;

/** Drops a kept game that can't be read. */
export function forget() {
  game?.stop();
  game = null;
  write(null);
}

/** What the front page can offer to go back to. */
export function waitingGame() {
  if (game && !game.ended) return { role: game.role, code: game.code };
  const kept = read();
  return kept && { role: kept.role, code: kept.role === 'host' ? kept.room.code : kept.seat.code };
}

function begin(next) {
  // A game that this device was running can't go on without it, so the others should know.
  if (game?.hosts && !game.ended && next.code !== game.code) game.session.close();
  game?.stop();
  game = next;
  game.begin();
  return game;
}

/** seat: { name, who } to play on this device too, or null when it is the screen everyone watches. */
export function open(settings, seat) {
  const together = new Together('host', { room: newRoom({ code: newCode(), secret: newToken(), settings }) });
  together.fresh = true;
  begin(together);
  if (seat) together.session.seat(seat);
  return together;
}

export function enter({ code, name, who }) {
  const kept = read();
  const token = kept?.role === 'guest' && kept.seat.code === code ? kept.seat.token : newToken();
  return begin(new Together('guest', { seat: { code, token, name, who } }));
}

/** Goes back into a game that was open on this device a while ago. */
export function resume() {
  if (game && !game.ended) return game;
  const kept = read();
  return kept && begin(new Together(kept.role, kept));
}

export class Together {
  constructor(role, { room, seat }) {
    this.role = role;
    this.code = role === 'host' ? room.code : seat.code;
    this.listeners = new Set();
    this.trouble = null;
    this.ended = null;
    /** True until the free server has accepted a new code for the first time. */
    this.fresh = false;
    this.help = { deal: -1 };
    this.startedAt = Date.now();
    this.make({ room, seat });
  }

  make({ room, seat }) {
    const events = { now: Date.now, changed: () => this.changed() };
    this.session = this.role === 'host'
      ? new HostSession(room, {
        ...events, byId, dealt: (ids) => ids.forEach(store.markSeen),
        context: (settings) => ({ pool: poolFor(QUESTIONS, settings), seen: store.get('seen', {}) }),
      })
      : new GuestSession(seat, { ...events, ended: (why) => this.finish(why) });
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  changed() {
    if (this.session && this.working) for (const listener of [...this.listeners]) listener();
  }

  /* ---------- What to show ---------- */

  get hosts() { return this.role === 'host'; }

  /** The player on this device. Null on the shared screen, and before a guest has been let in. */
  get me() {
    if (!this.hosts) return this.session.view?.me || null;
    const { room } = this.session;
    return room.players.find((player) => player.host) || null;
  }

  /** The game as this device may see it. Null until a guest has been let in. */
  get view() {
    if (this.hosts) {
      const view = this.session.view(this.me?.id ?? null);
      return { ...view, endsAt: this.session.clock };
    }
    const { view } = this.session;
    return view && { ...view, result: this.session.result };
  }

  /** The help this player has asked for in this round. */
  get helped() {
    const mine = this.hosts ? this.help : this.session.mine;
    const { deal } = this.hosts ? this.session.room : this.session.view || {};
    return mine.deal === deal ? mine : {};
  }

  /** While the backup is listening, what's wrong with the direct way is nobody's worry. */
  get problem() {
    if (this.trouble === null || !this.backup?.up) return this.trouble;
    return this.hosts ? null : 'nobody';
  }

  /** How a guest is connected right now. */
  get path() {
    if (this.hosts) return null;
    return this.session.direct ? 'direct' : this.session.linked ? 'backup' : null;
  }

  /** How long a guest has been trying without an answer. */
  get tryingFor() { return this.path ? 0 : Date.now() - this.lostAt; }

  /* ---------- What the player does ---------- */

  askHelp(kind) {
    if (this.hosts) {
      this.help = { ...this.helped, deal: this.session.room.deal, helped: true, [kind]: true };
      this.changed();
    } else this.session.help(kind);
  }

  answer(result) {
    if (this.hosts) this.session.act(this.me.id, { t: 'answer', deal: this.session.room.deal, helped: Boolean(this.helped.helped), ...result });
    else this.session.answer(result);
  }

  claim() {
    if (this.hosts) this.session.act(this.me.id, { t: 'answer', deal: this.session.room.deal, right: true, how: 'counted' });
    else this.session.claim();
  }

  ready() { this.session.ready(); }

  /** Leaves the game for good. On the device that runs it, that ends it for everyone. */
  leave() {
    if (!this.ended) {
      if (this.hosts) this.session.close();
      else this.session.leave();
    }
    if (this.ended !== 'elsewhere') write(null);
    this.stop();
    if (game === this) game = null;
  }

  /* ---------- Connecting ---------- */

  begin() {
    let hiddenAt = document.visibilityState === 'visible' ? 0 : Date.now();
    this.session.here = !hiddenAt;
    const wake = () => {
      this.line?.wake();
      this.backup?.wake();
    };
    const seen = () => {
      const here = document.visibilityState === 'visible';
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = here ? 0 : hiddenAt || Date.now();
      if (!here) this.keep();
      this.session.setHere(here);
      if (here) this.stayAwake();
      if (here && away >= AWAY) wake();
    };
    const back = (event) => { if (event.persisted) wake(); };
    const going = () => { this.keep(); this.session.setHere(false); };

    let beats = 0;
    const timer = setInterval(() => {
      this.session.tick();
      if (this.ended) return;
      const direct = !this.hosts && this.session.direct;
      this.line?.tick(direct ? null : !this.hosts && this.session.linked ? 'sometime' : 'now');
      this.mindBackup();
      if (++beats % 3 === 1) this.keep();
      this.changed();
    }, 1000);
    document.addEventListener('visibilitychange', seen);
    addEventListener('pageshow', back);
    addEventListener('pagehide', going);
    addEventListener('online', wake);

    this.working = true;
    const letGo = this.holdHere();
    this.stop = () => {
      this.stop = () => {};
      this.working = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
      removeEventListener('pageshow', back);
      removeEventListener('pagehide', going);
      removeEventListener('online', wake);
      letGo();
      this.line?.stop();
      this.backup?.stop();
      this.line = null;
      this.backup = null;
      this.awake?.release().catch(() => {});
    };
    this.directSince = 0;
    this.lostAt = Date.now();
    this.keep();
    this.connect();
    this.stayAwake();
  }

  stop() {}

  ways() {
    const { session } = this;
    return {
      open: (link) => session.open(link), message: (link, raw) => session.receive(link, raw),
      drop: (link) => session.drop(link), greet: (link) => session.greet?.(link),
    };
  }

  connect() {
    this.line?.stop();
    let mine = null;
    const events = {
      ...this.ways(),
      trouble: (what) => {
        if (mine !== null && this.line !== mine) return;
        // Someone else's game already has this brand new code, so take another one.
        if (what === 'busy' && this.fresh) {
          this.code = newCode();
          this.session.room = { ...this.session.room, code: this.code };
          this.backup?.stop();
          this.backup = null;
          this.connect();
          return;
        }
        if (what === null) this.fresh = false;
        this.trouble = what;
        this.changed();
      },
    };
    mine = this.hosts ? hostLine(this.code, this.session.room.secret, events) : guestLine(this.code, events);
    this.line = mine;
    this.changed();
  }

  /** The device that runs the game always listens on the backup too. A guest uses it only without a direct way. */
  mindBackup() {
    const now = Date.now();
    if (this.hosts) {
      if (!this.backup && (!this.fresh || now - this.startedAt > BACKUP_AFTER)) this.backup = board(this.code, true, this.ways());
    } else {
      if (this.session.linked) this.lostAt = now;
      if (this.session.direct) {
        this.directSince ||= now;
        this.noDirectSince = 0;
        if (this.backup && now - this.directSince > BACKUP_REST) {
          this.backup.stop();
          this.backup = null;
        }
      } else {
        this.directSince = 0;
        this.noDirectSince ||= now;
        if (!this.backup && (now - this.noDirectSince >= BACKUP_AFTER || this.trouble === 'browser')) this.backup = board(this.code, false, this.ways());
      }
    }
    this.backup?.tick();
  }

  keep() {
    if (this.ended) return;
    write(this.hosts ? { role: 'host', room: this.session.room } : { role: 'guest', seat: { ...this.session.seat, view: this.session.view, mine: this.session.mine } });
  }

  /** Keeps the screen on, where the browser can. A locked phone drops out of the game. */
  async stayAwake() {
    if (document.visibilityState !== 'visible') return;
    try { this.awake = await navigator.wakeLock?.request('screen'); } catch { /* The battery may be low. */ }
    if (!this.working) this.awake?.release().catch(() => {});
  }

  /** Tabs of one browser share the kept game, so only the one opened last may play it. */
  holdHere() {
    if (!navigator.locks) return () => {};
    let release = () => {};
    let done = false;
    navigator.locks.request(store.TOGETHER, { steal: true }, () => new Promise((resolve) => {
      release = resolve;
      if (done) resolve();
    })).catch(() => { if (!done) this.finish('elsewhere'); });
    return () => {
      done = true;
      release();
    };
  }

  finish(why) {
    if (this.ended) return;
    this.session.pause();
    this.ended = why;
    if (why !== 'elsewhere') write(null);
    this.stop();
    for (const listener of [...this.listeners]) listener();
  }

  /** Takes the game back from another tab. */
  playHere() {
    const kept = read();
    if (!kept) { this.leave(); return; }
    this.ended = null;
    this.trouble = null;
    this.make(kept);
    this.begin();
  }
}

export { byId };
