// Draws a QR code. It does only what a link to a game needs: plain text up to 106 bytes
// (versions 1 to 6), with the middle level of error correction.

// For each version: error correction bytes in a block, number of blocks, data bytes in a block.
const BLOCKS = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];

/* Arithmetic in the field the error correction works in. */
const EXP = new Array(512);
const LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data, count) {
  let factor = [1];
  for (let i = 0; i < count; i++) factor = [...factor, 0].map((value, at) => value ^ times(at ? factor[at - 1] : 0, EXP[i]));
  const rest = [...data, ...new Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead) factor.forEach((value, at) => { rest[i + at] ^= times(value, lead); });
  }
  return rest.slice(data.length);
}

function codewords(bytes, [extra, blocks, size]) {
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, 8);
  bytes.forEach((byte) => put(byte, 8));
  const room = blocks * size * 8;
  put(0, Math.min(4, room - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * size, (i + 1) * size));
  const checks = parts.map((part) => correction(part, extra));
  const out = [];
  for (let i = 0; i < size; i++) for (const part of parts) out.push(part[i]);
  for (let i = 0; i < extra; i++) for (const check of checks) out.push(check[i]);
  return out;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** How hard a pattern is to read, by the standard's four rules. */
function penalty(grid) {
  const size = grid.length;
  let score = 0;
  const lines = [...grid, ...grid.map((_, c) => grid.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    const text = line.map(Number).join('');
    for (const pattern of ['10111010000', '00001011101']) for (let at = text.indexOf(pattern); at >= 0; at = text.indexOf(pattern, at + 1)) score += 40;
  }
  for (let r = 1; r < size; r++) for (let c = 1; c < size; c++) if (grid[r][c] === grid[r - 1][c] && grid[r][c] === grid[r][c - 1] && grid[r][c] === grid[r - 1][c - 1]) score += 3;
  const dark = grid.flat().filter(Boolean).length / (size * size);
  return score + Math.floor(Math.abs(dark * 100 - 50) / 5) * 10;
}

/** The pattern for a text: rows of true (dark) and false. */
export function qrGrid(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = BLOCKS.findIndex((one) => one && one[1] * one[2] >= bytes.length + 2);
  if (version < 0) throw new Error('That is too long for this QR code');
  const size = 17 + version * 4;
  const grid = Array.from({ length: size }, () => new Array(size).fill(null));

  const finder = (top, left) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (grid[top + r]?.[left + c] === undefined) continue;
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      grid[top + r][left + c] = ring !== 2 && ring !== 4;
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  if (version > 1) {
    const middle = size - 7;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) grid[middle + r][middle + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1;
  }
  for (let i = 8; i < size - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;

  // The places for the format, kept free until the mask is known.
  const format = [[], []];
  for (let i = 0; i < 15; i++) {
    format[0].push(i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i]);
    format[1].push(i < 8 ? [8, size - 1 - i] : [size - 15 + i, 8]);
  }
  for (const [r, c] of format.flat()) grid[r][c] = false;
  grid[size - 8][8] = true;

  const free = [];
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let i = 0; i < size; i++) for (const c of [right, right - 1]) {
      const r = up ? size - 1 - i : i;
      if (grid[r][c] === null) free.push([r, c]);
    }
  }
  const bits = codewords(bytes, BLOCKS[version]).flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1));

  let best = null;
  MASKS.forEach((mask, number) => {
    const one = grid.map((row) => [...row]);
    free.forEach(([r, c], at) => { one[r][c] = Boolean(bits[at]) !== mask(r, c); });
    let rest = number << 10;
    for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
    const sign = ((number << 10) | rest) ^ 0x5412;
    for (const places of format) places.forEach(([r, c], i) => { one[r][c] = Boolean((sign >> i) & 1); });
    const cost = penalty(one);
    if (!best || cost < best.cost) best = { cost, grid: one };
  });
  return best.grid;
}

/** The same as one path, for an SVG with a view box of `size` by `size` that includes the quiet edge. */
export function qrPath(text, edge = 4) {
  const grid = qrGrid(text);
  const path = grid.flatMap((row, r) => row.map((dark, c) => (dark ? `M${c + edge} ${r + edge}h1v1h-1z` : ''))).join('');
  return { path, size: grid.length + edge * 2 };
}
