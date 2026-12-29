// What the game remembers, on this device only. If the browser refuses, it plays on without it.

const KEY = 'search-diligently';
/** A game on separate devices is kept apart, since it's saved every few seconds. */
export const TOGETHER = `${KEY}-together`;
let memory = null;

function load() {
  if (memory) return memory;
  try {
    memory = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    memory = {};
  }
  return memory;
}

export function get(name, fallback = null) {
  const value = load()[name];
  return value === undefined ? fallback : value;
}

export function set(name, value) {
  load()[name] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch { /* Private windows can refuse. The game still works until the page is closed. */ }
}

export function forgetAll() {
  memory = {};
  try { localStorage.removeItem(KEY); localStorage.removeItem(TOGETHER); } catch { /* same as above */ }
}

/** Counts how often a question has been shown, so that new ones come first. */
export function markSeen(id) {
  const seen = get('seen', {});
  set('seen', { ...seen, [id]: Math.min((seen[id] || 0) + 1, 99) });
}

/** Keeps the list of missed questions: a miss puts one on it, a right answer takes it off. */
export function markMissed(id, missed) {
  const list = get('missed', []).filter((one) => one !== id);
  set('missed', missed ? [id, ...list].slice(0, 100) : list);
}
