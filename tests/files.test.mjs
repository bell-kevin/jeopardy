// The site has no build step, so these make sure that nothing is missing or left behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const SITE = new URL('../site/', import.meta.url);
const read = (path) => readFileSync(new URL(path, SITE), 'utf8');
const files = readdirSync(SITE, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').split('/site/').at(-1).replace(/^\/+/, ''));

test('every script and style is saved for playing with no signal', () => {
  const saved = [...read('sw.js').matchAll(/^ {2}'([^']+)',$/gm)].map((match) => match[1]);
  for (const file of saved) if (file !== './') assert.ok(existsSync(new URL(file, SITE)), `sw.js lists ${file}, which isn't there`);
  for (const file of files.filter((one) => (/^(js|css|questions)\//.test(one) && !one.endsWith('.txt')) || one.endsWith('.woff2'))) assert.ok(saved.includes(file), `sw.js doesn't list ${file}`);
});

test('every address in the page is there and works under any repository name', () => {
  for (const [, path] of read('index.html').matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.ok(!path.startsWith('/'), `${path} would break on GitHub Pages`);
    assert.ok(existsSync(new URL(path, SITE)), path);
  }
  for (const { src } of JSON.parse(read('manifest.webmanifest')).icons) assert.ok(existsSync(new URL(src, SITE)), src);
});

test('nothing loads from another site', () => {
  for (const file of files.filter((one) => /\.(js|css|html)$/.test(one))) {
    assert.doesNotMatch(read(file), /(?:import|from|src=|url\()\s*['"(]?https?:/, file);
  }
});
