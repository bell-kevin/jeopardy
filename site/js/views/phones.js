// The screens before a game on separate devices: start one, join one, and set one up.
import { h, icon } from '../dom.js';
import { WHO } from '../pick.js';
import * as store from '../store.js';
import { checkConnection } from '../online/check.js';
import { CODE_LENGTH, NAME_LENGTH, cleanName, readCode } from '../online/messages.js';
import { current, enter, open, waitingGame } from '../online/together.js';
import { segment, topBar } from './parts.js';
import { savedScope, scopePicker } from './setup.js';

/** The code in the address someone opened, or null. */
export const linkedCode = () => { const code = new URLSearchParams(location.search).get('join'); return code && readCode(code); };

/** Takes the code out of the address, so that going back to the front page later doesn't join again. */
export function dropLink() {
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
}

/* ---------- Start or join ---------- */

function connectionCheck() {
  const holder = h('div.connection-check');
  const button = h('button.link', { type: 'button', onclick: async () => {
    holder.replaceChildren(h('p', { role: 'status' }, 'Checking. This takes about ten seconds.'));
    const { direct, backup } = await checkConnection();
    const text = direct && backup ? 'This device is ready. It can connect straight to other devices, and the backup works too.'
      : direct ? 'This device can connect straight to other devices. The backup didn’t answer, so if a phone can’t join, put both on the same Wi-Fi.'
        : backup ? 'This device is ready. It can’t connect straight to other devices from this network, so it will use the backup, which is a little slower.'
          : 'This device can’t reach other devices from here. Check your signal, or try another network or browser.';
    holder.replaceChildren(h('p', { role: 'status', 'data-good': direct || backup ? 'yes' : 'no' }, text), button);
    button.textContent = 'Check again';
  } }, 'Check this device’s connection');
  holder.append(button);
  return holder;
}

export function phonesView({ go }) {
  const waiting = waitingGame();
  const problem = h('p.problem', { role: 'alert' });
  const code = codeField('');
  return {
    title: 'Play on separate phones',
    node: h('div.screen', topBar({ onBack: () => go('home') }), h('main.setup.phones',
      h('h1', { tabindex: '-1' }, 'Play on separate phones'),
      h('p.lead', 'Everyone answers on their own phone at the same time, with questions at their own level.'),
      waiting && h('button.saved', { type: 'button', onclick: () => go('together') }, h('strong', `Go back to game ${waiting.code}`), h('span', waiting.role === 'host' ? 'This device runs it' : 'You joined it on this device')),
      h('section', h('h2', 'Start a game'),
        h('p', 'You get a code and a link to share. Your own phone can run the game, or a laptop or TV that everyone can see.'),
        h('button.primary.big', { type: 'button', onclick: () => go('host') }, 'Start a game')),
      h('section', h('h2', 'Join a game'),
        h('form.join-code', { onsubmit: (event) => {
          event.preventDefault();
          const found = readCode(code.input.value);
          if (!found) { problem.textContent = `A code has ${CODE_LENGTH} letters and numbers.`; code.input.focus(); return; }
          go(`join/${found}`);
        } }, code.node, h('button.secondary.big', { type: 'submit' }, 'Join')),
        problem),
      connectionCheck())),
  };
}

function codeField(value) {
  // Room for a whole link, in case someone pastes one.
  const input = h('input.code-input', { type: 'text', value, maxlength: 200, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Code' });
  return { input, node: h('label.field', h('span', 'Code'), input) };
}

/* ---------- Who is playing on this phone ---------- */

function seatFields(seat, label) {
  const about = h('p.hint', WHO[seat.who].about);
  const input = h('input', { type: 'text', value: seat.name, maxlength: NAME_LENGTH, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done', oninput: (event) => { seat.name = event.target.value; } });
  return {
    input,
    nodes: [
      h('label.field', h('span', label), input),
      h('div', segment({ label: 'Which questions?', value: seat.who, onChange: (who) => { seat.who = who; about.textContent = WHO[who].about; }, options: Object.entries(WHO).map(([value, who]) => ({ value, name: who.name })) }), about),
    ],
  };
}

const savedSeat = () => ({ name: '', who: 'mixed', ...store.get('seat', {}) });

export function joinView({ go, code }) {
  const seat = savedSeat();
  const problem = h('p.problem', { role: 'alert' });
  const fields = seatFields(seat, 'Your name, or your team’s name');
  return {
    title: `Join game ${code}`, focus: seat.name ? undefined : fields.input,
    node: h('div.screen', topBar({ onBack: () => { dropLink(); go('phones'); }, backLabel: 'Back' }), h('main.setup', h('form', { onsubmit: (event) => {
      event.preventDefault();
      const name = cleanName(seat.name);
      if (!name) { problem.textContent = 'Type a name first. A nickname is fine.'; fields.input.focus(); return; }
      store.set('seat', { name, who: seat.who });
      dropLink();
      enter({ code, name, who: seat.who });
      go('together', { instead: true });
    } },
      h('h1', { tabindex: '-1' }, 'Join game ', h('span.code-word', code)),
      fields.nodes, problem,
      h('button.primary.big', { type: 'submit' }, 'Join')))),
  };
}

/* ---------- Setting a game up ---------- */

export function hostSetup({ go }) {
  const running = current()?.hosts && !current().ended ? current() : null;
  // In the middle of a game there is nothing to change.
  if (running && ['ask', 'scores'].includes(running.session.room.phase)) { go('together', { instead: true }); return undefined; }
  const settings = { rounds: 8, answers: 'type', timer: 0, ...store.get('phoneSettings', {}), ...(running ? running.session.room.settings : {}) };
  const seat = savedSeat();
  let plays = running ? Boolean(running.me) : store.get('phonePlays', !matchMedia('(min-width: 52rem)').matches);
  const scope = savedScope();
  const start = h('button.primary.big', { type: 'submit' }, running ? 'Save' : 'Open the game');
  const problem = h('p.problem', { role: 'alert' });
  const fields = seatFields(seat, 'Your name, or your team’s name');
  const own = h('div.own-seat', { hidden: !plays }, fields.nodes);
  const picker = scopePicker(scope, (pool) => {
    start.disabled = pool.length === 0;
    problem.textContent = pool.length === 0 ? 'No questions fit. Add a topic or a book.' : '';
  });
  const node = h('div.screen', topBar({ onBack: () => go(running ? 'together' : 'phones', { instead: Boolean(running) }), backLabel: 'Back' }), h('main.setup', h('form', { onsubmit: (event) => {
    event.preventDefault();
    const name = cleanName(seat.name);
    if (plays && !name) { problem.textContent = 'Type your name first. A nickname is fine.'; fields.input.focus(); return; }
    const chosen = { rounds: settings.rounds, answers: settings.answers, timer: settings.timer };
    store.set('phoneSettings', chosen);
    store.set('phonePlays', plays);
    if (plays) store.set('seat', { name, who: seat.who });
    const all = { ...chosen, topics: [...scope.topics], books: [...scope.books] };
    if (running) {
      if (!plays && running.me) running.session.remove(running.me.id);
      running.session.lobby(all);
      if (plays) running.session.seat({ name, who: seat.who });
    } else open(all, plays ? { name, who: seat.who } : null);
    go('together', { instead: true });
  } },
    h('h1', { tabindex: '-1' }, running ? 'Change the game' : 'Start a game'),
    segment({ label: 'What is this device?', value: plays, onChange: (value) => { plays = value; own.hidden = !value; }, options: [{ value: true, name: 'My phone, I’m playing' }, { value: false, name: 'The screen we all watch' }], hint: 'Keep the game open here until the end, since this device runs it for everyone.' }),
    own,
    segment({ label: 'How many rounds?', value: settings.rounds, onChange: (value) => { settings.rounds = value; }, options: [5, 8, 12].map((value) => ({ value, name: String(value) })), hint: 'Everyone gets one question a round. The last round counts double.' }),
    segment({ label: 'How do people answer?', value: settings.answers, onChange: (value) => { settings.answers = value; }, options: [{ value: 'type', name: 'Type it' }, { value: 'pick', name: 'Pick from four' }], hint: 'Kids always get choices. Anyone who is typing can ask for the choices for half the points.' }),
    segment({ label: 'Time to answer', value: settings.timer, onChange: (value) => { settings.timer = value; }, options: [{ value: 0, name: 'No limit' }, { value: 30, name: '30 seconds' }, { value: 60, name: '1 minute' }], hint: 'With no limit, a round ends when everyone has answered.' }),
    picker.node, problem, start)));
  picker.update();
  return { title: running ? 'Change the game' : 'Start a game', node };
}
