// Keeps the whole game on the device, so that it works with no signal.
// The publish step writes the commit into VERSION. Every version gets a cache of its own,
// so a page never mixes old files with new ones.
const VERSION = 'dev';
const CACHE = `search-diligently-${VERSION}`;
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'fonts/marcellus.woff2',
  'fonts/atkinson-hyperlegible-next.woff2',
  'icons/icon.svg',
  'icons/icon-192.png',
  'js/main.js',
  'js/dom.js',
  'js/store.js',
  'js/refs.js',
  'js/answers.js',
  'js/pick.js',
  'js/game.js',
  'js/online/messages.js',
  'js/online/room.js',
  'js/online/host.js',
  'js/online/guest.js',
  'js/online/line.js',
  'js/online/board.js',
  'js/online/check.js',
  'js/online/qr.js',
  'js/online/together.js',
  'js/vendor/peerjs.js',
  'js/vendor/secp256k1.js',
  'js/views/parts.js',
  'js/views/home.js',
  'js/views/setup.js',
  'js/views/solo.js',
  'js/views/teams.js',
  'js/views/phones.js',
  'js/views/together.js',
  'js/views/browse.js',
  'js/views/about.js',
  'questions/index.js',
  'questions/prophets.js',
  'questions/people.js',
  'questions/places.js',
  'questions/verses.js',
  'questions/said.js',
  'questions/finish.js',
  'questions/things.js',
  'questions/history.js',
  'questions/heartland.js',
];

/** Asks for this version's copy by name, so that a server that is still updating can't hand over an old one. */
async function save(cache, file) {
  const response = await fetch(`${file}?v=${VERSION}`, { cache: 'reload' });
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  await cache.put(file, new Response(await response.blob(), { headers: { 'Content-Type': response.headers.get('Content-Type') } }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => Promise.all(FILES.map((file) => save(cache, file))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith('search-diligently-') && name !== CACHE).map((name) => caches.delete(name)))));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const saved = () => caches.open(CACHE).then((cache) => cache.match(event.request, { ignoreSearch: true }));
  // While someone is working on the code, the newest file wins. On the site, the saved one does.
  event.respondWith(VERSION === 'dev'
    ? fetch(event.request).catch(() => saved())
    : saved().then((hit) => hit || fetch(event.request)));
});
