// Bulk IBAN checksum validator.
//
// One pass over the input bytes. A 256-entry table carries each byte's
// mod-97 value (digits 0-9, letters 10-35 with a-z folded in, anything
// else -1); the tail loop uses a packed twin of that table whose high
// bits say how far the byte shifts the running number (a digit is one
// decimal place, a letter's two-digit value is two), so one table read
// gives both. Spaces are skipped wherever they sit. The first four
// characters are held back: they are six decimal digits once expanded,
// so after the tail they fold in as (tail mod 97) * 27 + head, because
// 10^6 mod 97 is 27. The remainder is reduced only past 10^7, keeping it
// a small integer, so the hot loop is a table read, a multiply and an
// add per character. The moment a line is known invalid, the scan jumps
// to its newline with the native Buffer search instead of walking the
// rest in JavaScript.

import fs from 'node:fs';

const table = new Int8Array(256).fill(-1);
for (let c = 48; c <= 57; c++) table[c] = c - 48;
for (let c = 65; c <= 90; c++) table[c] = c - 55;
for (let c = 97; c <= 122; c++) table[c] = c - 87;
const pack = new Int16Array(256).fill(-1);
for (let c = 0; c < 256; c++) {
  if (table[c] >= 0) pack[c] = ((table[c] > 9 ? 100 : 10) << 6) | table[c];
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

let cap = n * 2 + 1024;
let out = Buffer.allocUnsafe(cap);
let o = 0;
let i = 0;

// Write one answer line: CC, a space, VALID or INVALID, newline.
function emit(cc0, cc1, valid) {
  out[o++] = cc0;
  out[o++] = cc1;
  out[o++] = 32;
  if (valid) {
    out[o++] = 86; out[o++] = 65; out[o++] = 76;
    out[o++] = 73; out[o++] = 68; out[o++] = 10;
  } else {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
  }
}

// Skip to just past this line's newline, then answer it invalid.
function skipLine(cc0, cc1) {
  const nl = buf.indexOf(10, i);
  i = nl === -1 ? n : nl + 1;
  emit(cc0, cc1, false);
}

while (i < n) {
  if (o + 11 > cap) {
    const bigger = Buffer.allocUnsafe(cap * 2);
    out.copy(bigger, 0, 0, o);
    out = bigger;
    cap *= 2;
  }

  // Head, unrolled: two letters, then two check digits, spaces anywhere.
  let c;
  while (i < n && (c = buf[i]) === 32) i++;
  if (i >= n) { emit(88, 88, false); break; }
  if (c === 10) { i++; emit(88, 88, false); continue; }
  const h0 = table[c];
  i++;
  if (h0 < 10) { skipLine(88, 88); continue; }
  const cc0 = h0 + 55;

  while (i < n && (c = buf[i]) === 32) i++;
  if (i >= n || c === 10) {
    if (i < n) i++;
    emit(88, 88, false);
    continue;
  }
  const h1 = table[c];
  i++;
  if (h1 < 10) { skipLine(88, 88); continue; }
  const cc1 = h1 + 55;

  while (i < n && (c = buf[i]) === 32) i++;
  if (i >= n || c === 10) {
    if (i < n) i++;
    emit(cc0, cc1, false);
    continue;
  }
  const h2 = table[c];
  i++;
  if (h2 < 0 || h2 > 9) { skipLine(cc0, cc1); continue; }

  while (i < n && (c = buf[i]) === 32) i++;
  if (i >= n || c === 10) {
    if (i < n) i++;
    emit(cc0, cc1, false);
    continue;
  }
  const h3 = table[c];
  i++;
  if (h3 < 0 || h3 > 9) { skipLine(cc0, cc1); continue; }

  // Tail: everything after the check digits, accumulated in place.
  let pos = 4;
  let rem = 0;
  let bad = false;
  let eol = false;
  while (i < n) {
    c = buf[i++];
    if (c === 10) { eol = true; break; }
    if (c === 32) continue;
    const p = pack[c];
    if (p < 0) { bad = true; break; }
    pos++;
    if (pos > 34) { bad = true; break; }
    rem = rem * (p >> 6) + (p & 63);
    if (rem > 1e7) rem %= 97;
  }
  if (i >= n) eol = true;
  if (!eol) {
    const nl = buf.indexOf(10, i);
    i = nl === -1 ? n : nl + 1;
  }

  let valid = false;
  if (!bad && pos >= 15) {
    const head = ((h0 * 100 + h1) * 10 + h2) * 10 + h3;
    valid = ((rem % 97) * 27 + head) % 97 === 1;
  }
  emit(cc0, cc1, valid);
}

fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out.subarray(0, o));
