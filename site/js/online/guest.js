// A player's device in a game that another device runs. It shows what it is sent, answers, and
// asks again after a break. Like host.js, it knows nothing about the network.

import { BEAT, DEAD, QUIET, paceOf } from './host.js';
import { PROTOCOL, readFromHost } from './messages.js';

/** An answer that hasn't been taken in after this long is sent again. */
const AGAIN = 2500;

export class GuestSession {
  /**
   * @param {{ code: string, token: string, name: string, who: string, view?: object, mine?: object }} seat
   * @param {{ now: () => number, changed: () => void, ended: (why: string) => void }} events
   */
  constructor(seat, events) {
    this.seat = seat;
    this.events = events;
    this.view = seat.view || null;
    /** What this player has done in this round, kept here until the other side has it. */
    this.mine = seat.mine || { deal: -1 };
    this.here = true;
    this.hostHere = true;
    this.lines = [];
    this.over = false;
    this.askedAt = 0;
    this.tickAt = events.now();
  }

  /** The game answered not long ago. */
  get linked() {
    const now = this.events.now();
    return this.lines.some((line) => line.known && now - line.heardAt <= QUIET * paceOf(line));
  }

  /** ... and straight from one device to the other. */
  get direct() {
    const now = this.events.now();
    return this.lines.some((line) => line.known && paceOf(line) === 1 && now - line.heardAt <= QUIET);
  }

  /* ---------- Connections ---------- */

  open(link) {
    if (this.over) { link.close(); return; }
    const line = { link, known: false, heardAt: this.events.now(), saidAt: 0 };
    this.lines.push(line);
    this.hello(line);
  }

  hello(line) {
    const { token, name, who } = this.seat;
    this.say(line, { t: 'hello', v: PROTOCOL, token, name, who, here: this.here });
  }

  /** The other end has just turned up on a connection that was already open. */
  greet(link) {
    const line = this.lines.find((one) => one.link === link);
    if (line) this.hello(line);
  }

  drop(link) {
    this.lines = this.lines.filter((line) => line.link !== link);
    this.events.changed();
  }

  say(line, message) {
    line.saidAt = this.events.now();
    try { line.link.send(message); } catch { /* A broken connection is noticed by its silence. */ }
  }

  /** Says something the best way there is. */
  tell(message) {
    const now = this.events.now();
    const known = this.lines.filter((line) => line.known);
    const good = known.filter((line) => paceOf(line) === 1 && now - line.heardAt <= QUIET);
    for (const line of good.length ? good : known) this.say(line, message);
  }

  receive(link, raw) {
    const line = this.lines.find((one) => one.link === link);
    const message = readFromHost(raw);
    if (!line || !message || this.over) return;
    line.heardAt = this.events.now();
    if (message.t === 'who') { this.hello(line); return; }
    if (message.t === 'bye') { this.end(message.why); return; }
    line.known = true;
    if (message.t === 'beat') this.hostHere = message.here;
    // Two ways to the other side aren't equally fast, so an old view can come after a newer one.
    if (message.t === 'view' && !(this.view && message.n < this.view.n)) {
      this.hostHere = message.hostHere !== false;
      const now = this.events.now();
      this.view = { ...message, endsAt: typeof message.left === 'number' ? now + message.left : null };
      if (this.mine.deal !== message.deal) this.mine = { deal: message.deal };
      this.resend();
    }
    // On the slow way a message can get lost, so say that this one arrived.
    if (message.t === 'view' && paceOf(line) > 1) this.beat(line);
    this.events.changed();
  }

  /** An answer or a tap that went out just as the connection died goes out again. */
  resend() {
    const { view, mine } = this;
    const now = this.events.now();
    if (!view || view.deal !== mine.deal || now - this.askedAt < AGAIN) return;
    const me = view.players.find((player) => player.id === view.me.id);
    const lost = [
      mine.answer && !view.result && view.phase === 'ask' && mine.answer,
      mine.claim && view.result && !view.result.right && mine.claim,
      mine.ready && view.phase === 'scores' && me && !me.ready && { t: 'ready', deal: mine.deal },
    ].filter(Boolean);
    if (!lost.length) return;
    this.askedAt = now;
    lost.forEach((message) => this.tell(message));
  }

  /** Call about once a second. */
  tick() {
    const now = this.events.now();
    if (now - this.tickAt > BEAT) for (const line of this.lines) line.heardAt = Math.max(line.heardAt, now - QUIET * paceOf(line));
    this.tickAt = now;
    for (const line of this.lines) {
      if (!line.known && now - line.saidAt >= 3000 * paceOf(line)) this.hello(line);
      if (line.known && now - line.saidAt >= BEAT * paceOf(line)) this.beat(line);
    }
    for (const line of this.lines.filter((one) => now - one.heardAt > DEAD * paceOf(one))) {
      this.lines = this.lines.filter((one) => one !== line);
      line.link.close();
    }
    this.resend();
    this.events.changed();
  }

  beat(line) { this.say(line, { t: 'beat', here: this.here, have: this.view ? this.view.n : 0 }); }

  setHere(here) {
    this.here = here;
    for (const line of this.lines) if (line.known) this.beat(line);
  }

  /* ---------- What the player does ---------- */

  /** The result as this device knows it, before the other side has said it back. */
  get result() {
    const { view, mine } = this;
    if (!view) return null;
    const own = mine.deal === view.deal ? mine : {};
    if (own.claim && view.result && !view.result.right) return { ...view.result, right: true, how: 'counted' };
    return view.result || (view.phase === 'ask' && own.answer ? own.answer : null);
  }

  help(kind) {
    this.mine = { ...this.mine, helped: true, [kind]: true };
    this.events.changed();
  }

  answer({ right, said, how }) {
    if (!this.view || this.result) return;
    this.mine = { ...this.mine, answer: { t: 'answer', deal: this.view.deal, right, helped: Boolean(this.mine.helped), said, how } };
    this.askedAt = this.events.now();
    this.tell(this.mine.answer);
    this.events.changed();
  }

  /** "My answer means the same." */
  claim() {
    this.mine = { ...this.mine, claim: { t: 'answer', deal: this.view.deal, right: true, helped: Boolean(this.mine.helped), said: this.result?.said ?? null, how: 'counted' } };
    this.askedAt = this.events.now();
    this.tell(this.mine.claim);
    this.events.changed();
  }

  ready() {
    this.mine = { ...this.mine, ready: true };
    this.askedAt = this.events.now();
    this.tell({ t: 'ready', deal: this.view.deal });
    this.events.changed();
  }

  pause() {
    this.over = true;
    const lines = this.lines;
    this.lines = [];
    lines.forEach((line) => line.link.close());
  }

  leave() {
    this.tell({ t: 'leave' });
    const lines = this.lines;
    this.lines = [];
    this.over = true;
    setTimeout(() => lines.forEach((line) => line.link.close()), 400);
  }

  end(why) {
    if (this.over) return;
    this.pause();
    this.events.ended(why);
  }
}
