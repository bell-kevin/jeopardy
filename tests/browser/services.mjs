// Stand in for the free public services, so that the tests don't lean on them and can take them down.
// This started out in Connect 4 (https://github.com/bell-kevin/connect4game).

/**
 * PeerJS's server. It follows the rules of the real one: a name belongs to whoever registers it
 * first, the same secret gets it back, and a message for someone who isn't there waits five seconds.
 */
class Introductions {
  clients = new Map();
  waiting = [];
  up = true;
  /** Set to leave out the addresses, so that no two devices can ever reach each other directly. */
  blocked = false;

  accept(socket) {
    if (!this.up) { socket.close(); return; }
    const query = new URL(socket.url()).searchParams;
    const id = query.get('id');
    const token = query.get('token');
    const known = this.clients.get(id);
    if (known && known.token !== token) {
      socket.send(JSON.stringify({ type: 'ID-TAKEN', payload: { msg: 'ID is taken' } }));
      socket.close();
      return;
    }
    this.clients.set(id, { token, socket });
    // The real server doesn't greet someone who is only coming back.
    if (!known) socket.send(JSON.stringify({ type: 'OPEN' }));
    socket.onMessage((text) => {
      const message = { ...JSON.parse(String(text)), src: id };
      if (message.type !== 'HEARTBEAT') this.pass(message);
    });
    socket.onClose(() => { if (this.clients.get(id)?.socket === socket) this.clients.delete(id); });
    const mine = this.waiting.filter((one) => one.message.dst === id);
    this.waiting = this.waiting.filter((one) => one.message.dst !== id);
    for (const { message, timer } of mine) {
      clearTimeout(timer);
      this.pass(message);
    }
  }

  pass(message) {
    if (this.blocked && message.type === 'CANDIDATE') return;
    const to = this.clients.get(message.dst);
    if (to) { to.socket.send(JSON.stringify(message)); return; }
    const timer = setTimeout(() => {
      this.waiting = this.waiting.filter((one) => one.message !== message);
      this.clients.get(message.src)?.socket.send(JSON.stringify({ type: 'EXPIRE', src: message.dst, dst: message.src }));
    }, 5000);
    this.waiting.push({ message, timer });
  }
}

/** The public boards: they hand every message to whoever listens for its name, and keep nothing. */
class Boards {
  listeners = new Map();
  up = true;
  /** How many messages have gone through. */
  passed = 0;

  accept(socket) {
    if (!this.up) { socket.close(); return; }
    socket.onMessage((text) => {
      const [type, first, second] = JSON.parse(String(text));
      if (type === 'REQ') this.listeners.set(socket, { name: first, places: second['#x'] });
      if (type !== 'EVENT') return;
      if (!/^[0-9a-f]{64}$/.test(first.id) || !/^[0-9a-f]{64}$/.test(first.pubkey) || !/^[0-9a-f]{128}$/.test(first.sig)) throw new Error('A board would turn this message down');
      this.passed++;
      for (const [to, { name, places }] of this.listeners) if (first.tags.some(([tag, value]) => tag === 'x' && places.includes(value))) to.send(JSON.stringify(['EVENT', name, first]));
    });
    socket.onClose(() => this.listeners.delete(socket));
  }
}

export class Services {
  introductions = new Introductions();
  boards = new Boards();

  serve(context) {
    return context.routeWebSocket(/^wss:\/\//, (socket) => {
      if (new URL(socket.url()).hostname === '0.peerjs.com') this.introductions.accept(socket);
      else this.boards.accept(socket);
    });
  }

  goDown() {
    this.introductions.up = false;
    this.boards.up = false;
    for (const { socket } of this.introductions.clients.values()) socket.close();
    this.introductions.clients.clear();
    for (const socket of this.boards.listeners.keys()) socket.close();
    this.boards.listeners.clear();
  }

  comeUp() {
    this.introductions.up = true;
    this.boards.up = true;
  }
}

/** Runs in the page. Lets a test cut its direct connections without anyone being told, as when a phone loses its signal. */
export function breakableLinks() {
  const dead = new WeakSet();
  const all = new Set();
  const { send, addEventListener: listen } = RTCDataChannel.prototype;
  RTCDataChannel.prototype.send = function (data) {
    all.add(this);
    if (!dead.has(this)) send.call(this, data);
  };
  RTCDataChannel.prototype.addEventListener = function (type, listener, options) {
    all.add(this);
    listen.call(this, type, (event) => { if (type !== 'message' || !dead.has(this)) listener(event); }, options);
  };
  const handler = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
  Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
    configurable: true,
    get() { return handler.get.call(this); },
    set(listener) {
      all.add(this);
      handler.set.call(this, (event) => { if (!dead.has(this)) listener(event); });
    },
  });
  window.cut = () => { for (const channel of all) dead.add(channel); };
}
