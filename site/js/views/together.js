// The screens of a game on separate devices, from the code on the wall to the final scores.
// Others can answer while someone is typing, so only the parts that changed are drawn again.
import { h, icon, listOf, plural } from '../dom.js';
import { QUESTIONS, TOPICS } from '../../questions/index.js';
import { buildLexicon, checkAnswer } from '../answers.js';
import { LEVEL_NAMES } from '../pick.js';
import { joinLink } from '../online/messages.js';
import { qrPath } from '../online/qr.js';
import { byId, resume } from '../online/together.js';
import { standings } from '../online/room.js';
import { answerBlock, choiceList, clock, fullScreenButton, plate, questionText, topBar, topicOf, verse, verseList, whereToLook } from './parts.js';

const lexicon = buildLexicon(QUESTIONS);
const topicName = (id) => TOPICS.find((topic) => topic.id === id)?.name || '';

/** A holder whose content is made again only when its key changes. */
function live(selector, props = {}) {
  const node = h(selector, props);
  let last = null;
  return { node, set: (key, make) => { if (key !== last) { last = key; node.replaceChildren(...[make()].flat().filter(Boolean)); } } };
}

/** Asks before something that can't be undone. */
function sure({ title, text, yes, no, act }) {
  const dialog = h('dialog.sure', { 'aria-label': title, onclose: () => dialog.remove() },
    h('h2', title), h('p', text),
    h('div.actions', h('button.primary', { type: 'button', onclick: () => { dialog.close(); act(); } }, yes), h('button.secondary', { type: 'button', onclick: () => dialog.close() }, no)));
  document.body.append(dialog);
  dialog.showModal();
}

/* ---------- Getting people in ---------- */

function qrCode(text) {
  const { path, size } = qrPath(text, 3);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'A code to scan with a phone’s camera');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const dark = document.createElementNS(NS, 'path');
  dark.setAttribute('d', path);
  svg.append(dark);
  return svg;
}

/** The address to type. It may break only after a slash, so that nobody takes a hyphen in it for a line break. */
const address = () => `${location.host}${location.pathname}`.replace(/\/$/, '').split('/').flatMap((part, index) => [index > 0 && ['/', h('wbr')], h('span', part)]);

function invitation(code) {
  const link = joinLink(code, location.href);
  const said = h('p.reply', { role: 'status' });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      said.textContent = 'Copied. Send it to anyone who’s playing.';
    } catch {
      said.textContent = link;
    }
  };
  return plate({ label: 'How to join' },
    h('div.invite',
      qrCode(link),
      h('div.invite-text',
        h('p', 'Point a phone’s camera here, or open ', h('strong.address', address()), ' and type'),
        h('p.code', { 'aria-label': [...code].join(' ') }, code))),
    h('div.invite-actions',
      navigator.share && h('button.on-plate', { type: 'button', onclick: () => navigator.share({ title: 'Search Diligently', text: `Join my game with the code ${code}.`, url: link }).catch(() => {}) }, icon('share'), 'Share the link'),
      h('button.on-plate', { type: 'button', onclick: copy }, icon('copy'), 'Copy the link')),
    said);
}

/** The people in the game. onRemove is there only on the device that runs it. */
function peopleList(view, onRemove) {
  return h('ul.people', view.players.map((player) => h('li', { 'data-team': player.color, 'data-away': player.here ? undefined : 'yes' },
    h('span.person', player.name, player.id === view.me?.id && h('span.you', ' (you)'), !player.here && h('span.you', ' away')),
    onRemove && !player.host && h('button.quiet.icon-only', { type: 'button', 'aria-label': `Take ${player.name} out`, onclick: () => onRemove(player) }, icon('close')))));
}

const peopleKey = (view) => JSON.stringify(view.players.map((player) => [player.id, player.name, player.color, player.here, player.done, player.ready, player.score, player.plus]));

function playersDialog(game) {
  const list = live('div');
  const draw = () => list.set(peopleKey(game.view), () => peopleList(game.view, (player) => takeOut(game, player)));
  const off = game.subscribe(draw);
  draw();
  const dialog = h('dialog.players-dialog', { 'aria-label': 'Players', onclose: () => { off(); dialog.remove(); } },
    h('h2', 'More people can still join'), invitation(game.code), h('h2', 'Players'), list.node,
    h('button.primary', { type: 'button', onclick: () => dialog.close() }, 'Done'));
  document.body.append(dialog);
  dialog.showModal();
}

function takeOut(game, player) {
  sure({ title: `Take ${player.name} out of the game?`, text: 'Their score goes too. They can join again with the code.', yes: 'Take out', no: 'Keep', act: () => game.session.remove(player.id) });
}

/* ---------- The bar on top and the line under it ---------- */

function bar({ game, view, go, middle }) {
  const leave = () => sure(game.hosts
    ? { title: 'End the game for everyone?', text: view.phase === 'lobby' ? 'The code stops working.' : 'The scores will be gone.', yes: 'End the game', no: 'Keep playing', act: () => { game.leave(); go('home'); } }
    : { title: 'Leave the game?', text: 'Your score goes with you.', yes: 'Leave', no: 'Stay', act: () => { game.leave(); go('home'); } });
  const quick = view.phase === 'end' && !game.hosts;
  return topBar({
    onBack: quick ? () => { game.leave(); go('home'); } : leave, backLabel: game.hosts ? 'End' : 'Leave', middle,
    actions: [
      game.hosts && ['ask', 'scores'].includes(view.phase) && h('button.quiet', { type: 'button', onclick: () => playersDialog(game) }, 'Players'),
      game.hosts && !game.me && fullScreenButton(),
    ],
  });
}

const roundName = (view) => (view.double ? 'Last round, double points' : `Round ${view.round} of ${view.rounds}`);

/** What is wrong with the connection, if anything is, in words a player can use. */
function trouble(game, view) {
  if (game.hosts) {
    if (game.problem === 'server') return 'This device can’t reach the connection service right now, so nobody new can join. It keeps trying.';
    if (game.problem === 'busy') return 'Getting the game’s code back. This can take a minute.';
    if (game.problem === 'browser') return 'This browser can’t connect straight to phones, so they’ll use the slower backup.';
    return '';
  }
  if (!game.path && game.tryingFor > 2500) return view.phase === 'ask' ? 'Getting back into the game. You can still answer.' : 'Getting back into the game.';
  if (game.path && !game.session.hostHere) return 'The device that runs the game is put away, so the game is waiting for it.';
  return '';
}

/* ---------- Before the first round ---------- */

function lobbyScreen({ game, go }) {
  const view = game.view;
  const list = live('div');
  const connected = h('p.hint');
  const start = h('button.primary.big', { type: 'button', onclick: () => game.session.start() }, 'Start the game');
  const wait = h('p.hint', { role: 'status' });
  const update = (now) => {
    list.set(peopleKey(now), () => [
      h('h2', now.players.length ? plural(now.players.length, 'player') : 'Nobody has joined yet'),
      peopleList(now, game.hosts && ((player) => takeOut(game, player))),
    ]);
    if (game.hosts) {
      const others = now.players.filter((player) => !player.host).length;
      start.disabled = others === 0;
      wait.textContent = others ? '' : 'You can start when someone has joined.';
    } else connected.textContent = { direct: 'Connected directly.', backup: 'Connected through the backup, which is a little slower.' }[game.path] || '';
  };
  if (game.hosts) {
    return {
      title: 'Join the game', className: game.me ? '' : 'wide', update,
      parts: [bar({ game, view, go }), h('main.lobby',
        h('div', h('h1', { tabindex: '-1' }, 'Join the game'), invitation(game.code)),
        h('div.lobby-side', list.node,
          h('div.actions', start, h('button.secondary.big', { type: 'button', onclick: () => go('host') }, 'Change the game')), wait))],
    };
  }
  const host = view.players.find((player) => player.host);
  return {
    title: 'You’re in', update,
    parts: [bar({ game, view, go }), h('main.lobby-guest',
      h('h1', { tabindex: '-1' }, `You’re in, ${view.me.name}`),
      h('p.lead', host ? `The game begins when ${host.name} starts it.` : 'The game begins on the screen you all watch.'),
      list.node, connected,
      h('button.secondary', { type: 'button', onclick: () => go(`join/${game.code}`) }, 'Change my name or questions'))],
  };
}

/* ---------- A round, on a player's phone ---------- */

/** What someone has typed, kept while other parts of the screen are drawn again. */
const typed = { round: '', text: '' };

function clockFor(game, view) {
  return view.timer && view.endsAt && !view.result ? clock(view.timer, view.endsAt) : null;
}

const names = (view, ids) => listOf(view.players.filter((player) => ids.includes(player.id)).map((player) => player.name));

function askScreen({ game, go }) {
  const view = game.view;
  const { question, result } = view;
  const wants = game.helped;
  const top = bar({ game, view, go, middle: h('span.round', roundName(view)) });
  const wait = h('p.waiting', { role: 'status' });
  const onward = h('button.secondary', { type: 'button', hidden: true, onclick: () => game.session.next() }, 'Go on without waiting');
  const label = `${topicOf(question).name} · ${LEVEL_NAMES[question.level]}`;

  if (result) {
    const verdict = verdictOf(result);
    return {
      title: verdict, focusSelector: '.verdict',
      update: (now) => {
        const others = now.waiting.filter((id) => id !== now.me.id);
        wait.textContent = others.length ? `Waiting for ${names(now, others)}.` : 'Everyone has answered.';
        onward.hidden = !game.hosts || !others.length;
      },
      parts: [top, h('main',
        plate({ label: 'Answer' },
          h('p.plate-label', label),
          h('h1.asked', question.passage ? [question.q, ' ', `“${question.passage.replace('____', '…')}”`] : question.q),
          h('p.verdict', { role: 'status', tabindex: '-1', 'data-right': result.right ? 'yes' : 'no' }, verdict),
          !result.right && result.said && h('p.you-said', 'You said ', h('em', result.said)),
          answerBlock(question)),
        h('div.actions', claimButton(game, view), onward), wait)],
    };
  }

  const choices = view.pick || wants.choices ? view.choices : null;
  const reply = h('p.reply', { role: 'status' });
  const round = `${game.code} ${view.deal}`;
  const input = !choices && h('input', { type: 'text', id: 'answer', value: typed.round === round ? typed.text : '', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go', oninput: () => { typed.round = round; typed.text = input.value; } });
  const time = clockFor(game, view);
  const submit = (event) => {
    event.preventDefault();
    const checked = checkAnswer(question, input.value, lexicon);
    if (checked.verdict === 'close') {
      reply.textContent = checked.ask;
      input.focus();
      return;
    }
    game.answer({ right: checked.verdict === 'right', said: input.value.trim().slice(0, 80), how: checked.how });
  };
  // When the time is up, whatever is typed counts.
  const last = time && input && setTimeout(() => {
    const said = input.value.trim().slice(0, 80);
    if (said) { const checked = checkAnswer(question, said, lexicon); game.answer({ right: checked.verdict === 'right', said, how: checked.how }); }
  }, view.endsAt - Date.now());
  const worth = h('span');
  return {
    title: question.q, focus: input || undefined, cleanup: () => { time?.stop(); clearTimeout(last); },
    update: (now) => {
      worth.textContent = `${wants.helped ? now.worth / 2 : now.worth} points`;
      const done = now.players.filter((player) => player.done).length;
      wait.textContent = done ? `${done} of ${now.players.length} have answered.` : '';
    },
    parts: [top, h('main',
      h('div.turn-line', h('p', h('span.team-word', { 'data-team': view.me.color }, view.me.name), ' ', worth), time?.node),
      plate({ turned: !wants.helped, label: 'Question' },
        h('p.plate-label', label),
        questionText(question),
        wants.where && h('p.where', whereToLook(question)),
        choices
          ? choiceList({ choices, onPick: (choice) => game.answer({ right: choice === question.a, said: choice, how: 'exact' }) })
          : h('form.typed', { onsubmit: submit },
            h('label', { for: 'answer' }, 'Your answer'),
            h('div.typed-row', input, h('button.on-plate', { type: 'submit' }, 'Answer')),
            reply)),
      h('div.actions',
        !choices && h('button.secondary', { type: 'button', onclick: () => game.askHelp('choices') }, wants.helped ? 'Show choices' : 'Show choices for half'),
        !wants.where && h('button.secondary', { type: 'button', onclick: () => game.askHelp('where') }, wants.helped ? 'Where to look' : 'Where to look for half'),
        h('button.quiet', { type: 'button', onclick: () => game.answer({ right: false, said: null }) }, 'Pass')),
      wait)],
  };
}

function verdictOf(result) {
  if (!result) return 'The round ended before you answered';
  if (result.right) return { counted: 'Counted as right', spelling: 'Right, with a small spelling slip' }[result.how] || 'Right';
  return result.said === null ? 'You passed on this one' : 'Not this time';
}

/** Someone who typed an answer that means the same can say so. The others see what they typed. */
function claimButton(game, view) {
  const { result } = view;
  if (!result || result.right || result.said === null || view.pick || game.helped.choices) return null;
  return h('button.secondary', { type: 'button', onclick: () => game.claim() }, 'My answer means the same');
}

/* ---------- A round is over ---------- */

function scoreList(view) {
  return h('ol.round-scores', { 'aria-label': 'Scores' }, standings(view.players).map((player) => h('li', { 'data-team': player.color, 'data-me': player.id === view.me?.id ? 'yes' : undefined },
    h('span.standing-name', player.name, player.id === view.me?.id && h('span.sr', ' (you)')),
    h('span.standing-plus', player.plus ? `+${player.plus}` : ''),
    h('span.standing-points', String(player.score)))));
}

/** Who had a question, and what the ones who missed it said. */
function whoHadIt(view, group) {
  const nameOf = (id) => view.players.find((player) => player.id === id)?.name;
  return h('ul.had', group.players.filter((one) => nameOf(one.id)).map((one) => h('li', { 'data-right': one.right ? 'yes' : 'no' },
    icon(one.right ? 'check' : 'close'), h('span', nameOf(one.id), h('span.sr', one.right ? ' had it' : ' missed it'),
      !one.right && (one.said ? [' said ', h('em', one.said)] : one.said === undefined ? ' didn’t get to answer' : ' passed')))));
}

function nextButton(game, view) {
  const last = view.round >= view.rounds;
  if (game.hosts) return h('button.primary.big', { type: 'button', onclick: () => game.session.next() }, last ? 'See how it ended' : 'Next round');
  return h('button.primary.big', { type: 'button', onclick: () => game.ready() }, 'I’m ready');
}

function scoresScreen({ game, go }) {
  const view = game.view;
  const table = live('div');
  const verdict = live('div');
  const claim = live('div.actions');
  const mine = live('div');
  const others = live('div');
  const next = nextButton(game, view);
  const wait = h('p.waiting', { role: 'status' });
  const host = view.players.find((player) => player.host);
  const groupsKey = (now) => JSON.stringify(now.groups);
  return {
    title: `After round ${view.round}`, focus: next,
    update: (now) => {
      const me = now.players.find((player) => player.id === now.me.id);
      const set = now.players.filter((player) => player.here && player.ready && !player.host).length;
      table.set(peopleKey(now), () => scoreList(now));
      verdict.set(JSON.stringify(now.result), () => h('p.verdict', { 'data-right': now.result?.right ? 'yes' : 'no' }, verdictOf(now.result)));
      claim.set(String(Boolean(claimButton(game, now))), () => claimButton(game, now));
      const isMine = (group) => group.players.some((one) => one.id === now.me.id);
      const rest = now.groups.filter((group) => !isMine(group) && byId(group.id));
      mine.set(groupsKey(now), () => now.groups.filter(isMine).map((group) => whoHadIt(now, group)));
      others.set(groupsKey(now), () => rest.length > 0 && h('section', h('h2', 'What the others had'), h('ul.verses', rest.map((group) => h('li', verse(byId(group.id)), whoHadIt(now, group))))));
      if (!game.hosts) {
        const isSet = me?.ready || game.session.mine.ready;
        next.disabled = Boolean(isSet);
        next.textContent = isSet ? 'Ready' : 'I’m ready';
        const late = now.players.filter((player) => player.here && !player.ready && player.id !== now.me.id);
        wait.textContent = host ? `${host.name} starts the next round.` : isSet && late.length ? `Waiting for ${listOf(late.map((player) => player.name))}.` : 'The next round starts when everyone is ready.';
        if (now.round >= now.rounds && host) wait.textContent = `That was the last round. ${host.name} shows how it ended.`;
      } else wait.textContent = set ? `${set} of ${now.players.filter((player) => player.here && !player.host).length} ready.` : '';
    },
    parts: [bar({ game, view, go, middle: h('span.round', topicName(view.topic)) }), h('main.after',
      h('h1', { tabindex: '-1' }, `After round ${view.round} of ${view.rounds}`),
      verdict.node, table.node, h('div.actions', next), wait,
      h('section', h('h2', 'Your question'),
        plate({ label: 'Answer' }, h('p.asked', view.question.passage ? [view.question.q, ' ', `“${view.question.passage.replace('____', '…')}”`] : view.question.q), answerBlock(view.question), mine.node), claim.node),
      others.node)],
  };
}

/* ---------- The screen everyone watches ---------- */

/** One plate for each question of the round, first turned to the question and then to the answer. */
function boardScreen({ game, go }) {
  const view = game.view;
  const over = view.phase === 'scores';
  const time = over ? null : clockFor(game, view);
  const side = live('div.board-side');
  const wait = h('p.waiting', { role: 'status' });
  const onward = over ? nextButton(game, view) : h('button.secondary.big', { type: 'button', hidden: true, onclick: () => game.session.next() }, 'Go on without waiting');
  const under = view.groups.map((group) => ({ group, who: live('div') }));
  const nameOf = (now, id) => now.players.find((player) => player.id === id);
  return {
    title: over ? `After round ${view.round}` : `${roundName(view)}: ${topicName(view.topic)}`, className: 'wide', cleanup: time?.stop, focusSelector: over ? '.primary' : undefined,
    update: (now) => {
      for (const { group, who } of under) {
        const same = now.groups.find((one) => one.id === group.id);
        if (!same) continue;
        const people = same.players.map((one) => nameOf(now, one.id)).filter(Boolean);
        who.set(JSON.stringify([same, people.map((player) => [player.name, player.done, player.here])]), () => (over ? whoHadIt(now, same) : h('ul.had', people.map((player) => h('li', { 'data-done': player.done ? 'yes' : undefined, 'data-away': player.here ? undefined : 'yes', 'data-team': player.color },
          player.done ? icon('check') : h('i.dot'), h('span', player.name, h('span.sr', player.done ? ' has answered' : ''), !player.here && ' (away)'))))));
      }
      if (over) {
        side.set(peopleKey(now), () => scoreList(now));
        const here = now.players.filter((player) => player.here);
        const set = here.filter((player) => player.ready).length;
        wait.textContent = set ? `${set} of ${here.length} ready. It goes on when everyone is.` : '';
      } else {
        const done = now.players.filter((player) => player.done).length;
        onward.hidden = !done;
        wait.textContent = done && now.waiting.length ? `Waiting for ${names(now, now.waiting)}` : '';
      }
    },
    parts: [bar({ game, view, go, middle: h('span.round', roundName(view)) }), h('main.board', { 'data-over': over ? 'yes' : undefined },
      h('div.board-head', h('h1', { tabindex: '-1' }, topicName(view.topic)), time?.node),
      h('div.board-body',
        h('div.boards', { 'data-count': String(view.groups.length) }, under.map(({ group, who }) => {
          const question = byId(group.id);
          return plate({ turned: !over, label: `${over ? 'Answer' : 'Question'}: ${LEVEL_NAMES[question.level]}` },
            h('p.plate-label', LEVEL_NAMES[question.level]),
            over
              ? [h('p.asked', question.passage ? [question.q, ' ', `“${question.passage.replace('____', '…')}”`] : question.q), answerBlock(question)]
              : [questionText(question)].flat().map((node) => (node.tagName === 'H1' ? h('p', { class: node.className, 'data-size': node.dataset.size }, ...node.childNodes) : node)),
            who.node);
        })),
        over && side.node),
      h('div.board-foot', wait, h('div.actions', onward)))],
  };
}

/* ---------- The end ---------- */

function endScreen({ game, go }) {
  const view = game.view;
  const places = standings(view.players);
  const winners = places.filter((player) => player.place === 1);
  const headline = places.length === 0 ? 'The game is over' : winners.length === places.length && places.length > 1 ? 'It’s a tie' : winners.length > 1 ? `${listOf(winners.map((player) => player.name))} share first place` : `${winners[0].name} won`;
  const known = (right) => (view.log || []).filter((one) => one.right === right).map((one) => byId(one.id)).filter(Boolean);
  const missed = known(false);
  const had = known(true);
  const host = view.players.find((player) => player.host);
  const wait = h('p.waiting', { role: 'status' });
  return {
    title: headline, className: 'wide',
    update: () => { if (!game.hosts) wait.textContent = game.ended ? 'The game has been closed.' : host ? `${host.name} can start another game.` : 'Another game can start on the screen you all watch.'; },
    parts: [bar({ game, view, go }), h('main.end.team-end',
      h('h1.score', { tabindex: '-1' }, headline),
      h('div.end-first', h('ol.standings', places.map((player) => h('li', { 'data-team': player.color }, h('span.place', String(player.place)), h('span.standing-name', player.name, player.id === view.me?.id && h('span.you', ' (you)')), h('span.standing-points', String(player.score))))),
        game.hosts
          ? h('div.actions', h('button.primary.big', { type: 'button', onclick: () => game.session.start() }, 'Play again'), h('button.secondary.big', { type: 'button', onclick: () => { game.session.lobby(); } }, 'Let more people in'))
          : wait),
      h('div.end-verses',
        missed.length > 0 && h('section', h('h2', view.me ? plural(missed.length, 'answer to read about', 'answers to read about') : 'Read about these together'), verseList(missed)),
        had.length > 0 && h('details.known', { open: missed.length === 0 }, h('summary', view.me ? 'The ones you knew' : 'The ones everyone knew'), verseList(had))))],
  };
}

/* ---------- Getting in, and when it doesn't work ---------- */

function connectingScreen({ game, go }) {
  const words = h('p.lead', { role: 'status' });
  const other = h('div.actions', { hidden: true }, h('button.secondary.big', { type: 'button', onclick: () => { game.leave(); go('phones'); } }, 'Try another code'));
  return {
    title: 'Joining', update: () => {
      const slow = game.tryingFor > 12_000 || (game.problem === 'nobody' && game.tryingFor > 6000);
      other.hidden = !slow;
      words.textContent = !slow ? 'This takes a few seconds.'
        : game.problem === 'server' ? 'This phone can’t reach the connection service. Check your signal. It keeps trying.'
          : 'It isn’t answering. Check the code, and that the game is still open on the other device. This phone keeps trying.';
    },
    parts: [topBar({ onBack: () => { game.leave(); go('phones'); }, backLabel: 'Back' }), h('main.connecting', h('h1', { tabindex: '-1' }, 'Joining game ', h('span.code-word', game.code)), words, other)],
  };
}

const ENDINGS = {
  closed: ['The game has ended', 'The device that ran it closed it.'],
  removed: ['You’re out of the game', 'The device that runs the game took you out. You can join again with the code.'],
  full: ['This game is full', 'It has as many players as it can take. You could share a phone with someone and play as a team.'],
  version: ['The two devices have different versions', 'Load the page again on both of them, and then join again.'],
};

function endedScreen({ game, go }) {
  if (game.ended === 'elsewhere') {
    return {
      title: 'Open in another tab',
      parts: [topBar({ onBack: () => { game.leave(); go('home'); } }), h('main', h('h1', { tabindex: '-1' }, 'This game is open in another tab'), h('p.lead', 'Only one tab at a time can play it.'), h('div.actions', h('button.primary.big', { type: 'button', onclick: () => game.playHere() }, 'Play here')))],
    };
  }
  const [title, text] = ENDINGS[game.ended] || ENDINGS.closed;
  return { title, parts: [topBar({ onBack: () => { game.leave(); go('home'); } }), h('main', h('h1', { tabindex: '-1' }, title), h('p.lead', text), h('div.actions', h('button.primary.big', { type: 'button', onclick: () => { game.leave(); go('phones'); } }, 'Join a game')))] };
}

/** Which screen fits now. The key changes when the whole screen has to be made again. */
function choose(game, view) {
  if (game.ended && !(game.ended === 'closed' && view?.phase === 'end')) return [`ended:${game.ended}`, endedScreen];
  if (!view) return ['connecting', connectingScreen];
  if (view.phase === 'lobby') return [`lobby:${game.code}:${view.me?.name}`, lobbyScreen];
  if (view.phase === 'end') return [`end:${view.deal}:${Boolean(view.me)}`, endScreen];
  if (!view.me) return [`board:${view.deal}:${view.phase}`, boardScreen];
  if (!view.question) return ['between', betweenScreen];
  if (view.phase === 'scores') return [`scores:${view.deal}`, scoresScreen];
  const { where, choices } = game.helped;
  return [`ask:${view.deal}:${where}:${choices}:${view.result ? `${view.result.right}${view.result.how}` : ''}`, askScreen];
}

/** For someone who comes in while the others look at the scores. */
function betweenScreen({ game, go }) {
  const view = game.view;
  return { title: 'You’re in', parts: [bar({ game, view, go }), h('main', h('h1', { tabindex: '-1' }, `You’re in, ${view.me.name}`), h('p.lead', 'You get your first question in the next round.'), scoreList(view))] };
}

export function togetherView({ go, setTitle }) {
  const game = resume();
  if (!game) return null;
  const banner = h('p.banner', { role: 'status', hidden: true });
  const frame = h('div.screen');
  let key = '';
  let screen = null;
  let focus = null;
  const draw = () => {
    const view = game.view;
    const [next, make] = choose(game, view);
    if (next !== key) {
      const round = (text) => text.split(':').slice(0, 2).join(':');
      const moved = round(next) !== round(key);
      key = next;
      screen?.cleanup?.();
      screen = make({ game, go });
      frame.className = ['screen', 'playing', screen.className].filter(Boolean).join(' ');
      frame.replaceChildren(screen.parts[0], banner, ...screen.parts.slice(1));
      focus = screen.focus || (screen.focusSelector && frame.querySelector(screen.focusSelector)) || frame.querySelector('h1');
      if (frame.isConnected) {
        setTitle(screen.title);
        if (moved) scrollTo(0, 0);
        if (!document.querySelector('dialog[open]')) focus?.focus({ preventScroll: true });
      }
    }
    screen.update?.(view);
    const words = view && !game.ended ? trouble(game, view) : '';
    banner.textContent = words;
    banner.hidden = !words;
  };
  draw();
  const off = game.subscribe(draw);
  return { title: screen.title, node: frame, focus, cleanup: () => { off(); screen?.cleanup?.(); } };
}
