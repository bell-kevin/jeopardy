// The device that runs a game on separate devices. It knows who is on which connection, sends
// every player their own view, and moves the game along when someone drops out.
// It knows nothing about the network beyond the small link it is handed ({ pace, send, close }),
// so the tests can drive it and cut the line wherever they like.

import { answer, closeRound, goOn, join, playerWith, ready, remove, start, toLobby, viewFor } from './room.js';
import { PROTOCOL, readFromPlayer } from './messages.js';

/** Both ends speak up this often, so silence means something. */
export const BEAT = 4000;
/** Silent for this long: that device counts as away. */
export const QUIET = 10_000;
/** Silent for this long: the connection is dead, even if it still looks open. */
export const DEAD = 18_000;
/** How long a round waits for someone who has just dropped out. */
export const GRACE = 20_000;
/** A little extra on the clock, for an answer that is on its way. */
const ON_ITS_WAY = 2000;
/** On the slow way, a player hears at most this often, and hears again if there was no word that it arrived. */
const SLOW_GAP = 900;
const SLOW_AGAIN = 3000;

export const paceOf = (line) => line.link.pace || 1;

export class HostSession {
  /**
   * @param {object} room
   * @param {{ now: () => number, changed: () => void, dealt: (ids: string[]) => void, context: () => object, byId: (id: string) => object }} events
   */
  constructor(room, events) {
    this.events = events;
    // Views are numbered, and a device only takes a newer one. The jump covers any that weren't saved.
    this.room = { ...room, rev: room.rev + 1000 };
    /** True while this page is on screen. */
    this.here = true;
    this.lines = [];
    this.over = false;
    this.tickAt = events.now();
    this.lastHere = new Map(room.players.map((player) => [player.id, events.now()]));
    this.known = '';
    this.setClock();
  }

  /* ---------- Who is here ---------- */

  isHere = (id) => {
    const player = this.room.players.find((one) => one.id === id);
    if (!player) return false;
    if (player.host) return this.here;
    const now = this.events.now();
    return this.lines.some((line) => line.id === id && line.here && now - line.heardAt <= QUIET * paceOf(line));
  };

  /** Who the round is waiting for: players without an answer who are here, or were a moment ago. */
  waiting() {
    if (this.room.phase !== 'ask') return [];
    const now = this.events.now();
    return this.room.players.filter((player) => player.group !== null && !player.result
      && (this.isHere(player.id) || now - (this.lastHere.get(player.id) || 0) < GRACE));
  }

  present() {
    return this.room.players.filter((player) => this.isHere(player.id));
  }

  /* ---------- Connections ---------- */

  open(link) {
    if (this.over) { link.close(); return; }
    this.lines.push({ link, id: null, here: true, heardAt: this.events.now(), saidAt: 0, sent: 0, sentAt: 0, have: 0 });
  }

  drop(link) {
    this.lines = this.lines.filter((line) => line.link !== link);
    this.look();
  }

  receive(link, raw) {
    const line = this.lines.find((one) => one.link === link);
    const message = readFromPlayer(raw);
    if (!line || !message || this.over) return;
    const now = this.events.now();
    line.heardAt = now;
    if (message.t === 'hello') { this.hello(line, message); return; }
    if (line.id === null) {
      // This page has started afresh and doesn't know who is calling.
      this.say(line, { t: 'who' });
      return;
    }
    if (message.t === 'beat') {
      line.here = message.here;
      line.have = message.have;
      if (message.have !== this.room.rev && now - line.sentAt > 1500 * paceOf(line)) this.sendView(line);
      this.look();
    } else this.act(line.id, message);
  }

  hello(line, message) {
    if (message.v !== PROTOCOL) { this.goodbye(line, 'version'); return; }
    const old = playerWith(this.room, message.token);
    const { room, player } = join(this.room, message);
    if (!player) { this.goodbye(line, 'full'); return; }
    // The same phone is back on a new connection, so the one before it isn't needed any more.
    for (const other of this.lines.filter((one) => one !== line && one.id === player.id && paceOf(one) === paceOf(line))) this.hangUp(other);
    line.id = player.id;
    line.here = message.here;
    this.lastHere.set(player.id, this.events.now());
    if (old && old.name === player.name && old.who === player.who) { this.sendView(line); this.look(); } else this.change(room);
  }

  say(line, message) {
    line.saidAt = this.events.now();
    try { line.link.send(message); } catch { /* A broken connection is noticed by its silence. */ }
  }

  hangUp(line) {
    this.lines = this.lines.filter((one) => one !== line);
    line.link.close();
  }

  goodbye(line, why) {
    this.say(line, { t: 'bye', why });
    this.lines = this.lines.filter((one) => one !== line);
    // Give the message a moment to arrive before hanging up.
    setTimeout(() => line.link.close(), 500);
  }

  /** The best way to a player: straight, if that works, or else any other. */
  linesTo(id) {
    const now = this.events.now();
    const all = this.lines.filter((line) => line.id === id);
    const good = all.filter((line) => paceOf(line) === 1 && now - line.heardAt <= QUIET);
    return good.length ? good : all;
  }

  /* ---------- What everyone sees ---------- */

  view(id) {
    const now = this.events.now();
    return {
      ...viewFor(this.room, id, { byId: this.events.byId, isHere: this.isHere }),
      hostHere: this.here, waiting: this.waiting().map((player) => player.id),
      left: this.clock ? Math.max(0, this.clock - now) : null,
    };
  }

  sendView(line) {
    line.sent = this.room.rev;
    line.sentAt = this.events.now();
    this.say(line, { t: 'view', v: PROTOCOL, n: this.room.rev, ...this.view(line.id) });
  }

  tellAll() {
    const now = this.events.now();
    for (const player of this.room.players) for (const line of this.linesTo(player.id)) {
      if (paceOf(line) === 1 ? line.sent !== this.room.rev : line.have !== this.room.rev && now - line.sentAt >= (line.sent === this.room.rev ? SLOW_AGAIN : SLOW_GAP)) this.sendView(line);
    }
  }

  /** Takes a new state of the game, and tells everyone. */
  change(room) {
    if (room === this.room) return;
    const { deal } = this.room;
    this.room = { ...room, rev: this.room.rev + 1 };
    if (room.deal !== deal) this.events.dealt(room.groups.map((group) => group.id));
    if (room.deal !== deal || room.phase !== 'ask') this.setClock();
    this.known = this.who();
    this.tellAll();
    this.events.changed();
  }

  setClock() {
    const { phase, settings } = this.room;
    this.clock = phase === 'ask' && settings.timer ? this.events.now() + settings.timer * 1000 : null;
  }

  /** A line of text that changes when someone comes or goes. */
  who() {
    return `${this.here} ${this.room.players.map((player) => `${player.id}${this.isHere(player.id)}`)} ${this.waiting().map((player) => player.id)}`;
  }

  /** Looks at who is here now, and moves the game along if nobody is left to wait for. */
  look() {
    if (this.over) return;
    const now = this.events.now();
    for (const player of this.present()) this.lastHere.set(player.id, now);
    const { phase, players } = this.room;
    if (phase === 'ask' && ((players.some((player) => player.result) && !this.waiting().length) || (this.clock && now > this.clock + ON_ITS_WAY))) {
      this.change(closeRound(this.room));
      return;
    }
    if (phase === 'scores') {
      const here = this.present();
      if (here.length && here.every((player) => player.ready)) { this.next(); return; }
    }
    if (this.known !== this.who()) {
      this.known = this.who();
      this.room = { ...this.room, rev: this.room.rev + 1 };
      this.tellAll();
    }
    this.events.changed();
  }

  /** Call about once a second. */
  tick() {
    const now = this.events.now();
    // After a sleep, give the others a moment to be heard before calling their connections dead.
    if (now - this.tickAt > BEAT) for (const line of this.lines) line.heardAt = Math.max(line.heardAt, now - QUIET * paceOf(line));
    this.tickAt = now;
    for (const line of this.lines.filter((one) => now - one.heardAt > DEAD * paceOf(one))) this.hangUp(line);
    this.look();
    this.tellAll();
    for (const line of this.lines) if (line.id !== null && now - line.saidAt >= BEAT * paceOf(line)) this.say(line, { t: 'beat', here: this.here });
  }

  setHere(here) {
    this.here = here;
    for (const line of this.lines) if (line.id !== null) this.say(line, { t: 'beat', here });
    this.look();
  }

  /* ---------- What the players do ---------- */

  act(id, message) {
    if (message.t === 'answer') this.change(answer(this.room, id, message));
    if (message.t === 'ready') this.change(ready(this.room, id, message.deal));
    if (message.t === 'leave') this.remove(id, null);
    this.look();
  }

  /* ---------- What only this device can do ---------- */

  start() {
    // Whoever left before the start doesn't take up a place in the game.
    const here = this.room.players.filter((player) => this.isHere(player.id) || this.events.now() - (this.lastHere.get(player.id) || 0) < GRACE);
    this.change(start({ ...this.room, players: here.length ? here : this.room.players }, this.events.context(this.room.settings)));
  }

  /** Ends the round without waiting any longer, or goes on to the next one. */
  next() {
    if (this.room.phase === 'ask') this.change(closeRound(this.room));
    else if (this.room.phase === 'scores') this.change(goOn(this.room, this.events.context(this.room.settings)));
  }

  lobby(settings = this.room.settings) {
    this.change({ ...toLobby(this.room), settings });
  }

  /** Puts the player on this device in the game, or changes how they're called. */
  seat({ name, who }) {
    const { room } = join(this.room, { token: this.room.secret, name, who, host: true });
    this.change(room);
  }

  remove(id, why = 'removed') {
    for (const line of this.lines.filter((one) => one.id === id)) {
      if (why) this.goodbye(line, why);
      else this.hangUp(line);
    }
    this.change(remove(this.room, id));
    this.look();
  }

  /** Stops this page's side without ending the game, so that it can be picked up again. */
  pause() {
    this.over = true;
    for (const line of [...this.lines]) this.hangUp(line);
  }

  /** Ends the game for everyone. */
  close() {
    for (const line of [...this.lines]) this.goodbye(line, 'closed');
    this.over = true;
  }
}
