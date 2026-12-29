import assert from 'node:assert/strict';
import test from 'node:test';
import { createPrng } from '../core/corpora.ts';
import {
  E10_FRAMING_BYTES,
  E10_HEADER_BYTES,
  decodeE10,
  encodeE10,
  verifyE10Container,
} from '../core/e10Codec.ts';
import { utf8ToBytes } from '../core/entropy.ts';
import { bytesEqual, sha256Hex } from '../core/sha256.ts';

function rev(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) out[i] = src[src.length - 1 - i];
  return out;
}

test('E10 lossless round-trip on empty, 1-byte, edge, and binary inputs', () => {
  const fullRange = new Uint8Array(256);
  for (let i = 0; i < 256; i++) fullRange[i] = i;

  const samples: Uint8Array[] = [
    new Uint8Array(0),
    new Uint8Array([0x00]),
    new Uint8Array([0xff]),
    new Uint8Array([0x41, 0x41]),
    new Uint8Array([0x41, 0x42, 0x41]),
    new Uint8Array(256).fill(0x5a),
    new Uint8Array(1000).fill(0x00),
    fullRange,
    utf8ToBytes('ABCDCBA_XYZ_1234567890987654321_RACECAR'),
  ];

  for (const allowDnaRc of [false, true]) {
    for (const input of samples) {
      const enc = encodeE10(input, { allowDnaRc, maxPasses: 8, previewTokenLimit: 16 });
      const dec = decodeE10(enc.bytes);
      assert.equal(dec.sha256Verified, true);
      assert.equal(dec.originalSize, input.length);
      assert.equal(dec.sha256Hex, sha256Hex(input));
      assert.equal(bytesEqual(dec.bytes, input), true);
      assert.equal(enc.framingBytes, E10_FRAMING_BYTES);
    }
  }
});

test('E10 folds single high-entropy palindrome ~2x and recursive 4-fold mirror exponentially', () => {
  const rng = createPrng(0xbeef1234);
  const w = new Uint8Array(2048);
  for (let i = 0; i < w.length; i++) w[i] = Math.floor(rng() * 256);

  const singleMirror = new Uint8Array(4096);
  singleMirror.set(w, 0);
  singleMirror.set(rev(w), 2048);

  const enc1 = encodeE10(singleMirror, { maxPasses: 1 });
  assert.equal(enc1.passesUsed, 1);
  assert.ok(enc1.bytes.length < 2110, `expected ~2092B, got ${enc1.bytes.length}`);
  assert.equal(bytesEqual(decodeE10(enc1.bytes).bytes, singleMirror), true);

  // 4-fold recursive mirror
  let wave = new Uint8Array(128);
  for (let i = 0; i < wave.length; i++) wave[i] = Math.floor(rng() * 256);
  for (let d = 0; d < 4; d++) {
    const next = new Uint8Array(wave.length * 2);
    next.set(wave, 0);
    next.set(rev(wave), wave.length);
    wave = next;
  }
  const encRec = encodeE10(wave, { maxPasses: 8 });
  assert.ok(encRec.passesUsed >= 3, `expected >=3 passes, got ${encRec.passesUsed}`);
  assert.ok(encRec.bytes.length < 300, `expected <300B from 2048B, got ${encRec.bytes.length}`);
  assert.equal(bytesEqual(decodeE10(encRec.bytes).bytes, wave), true);
});

test('E10-RC folds Watson-Crick DNA inverted-repeat hairpins losslessly', () => {
  const stem = utf8ToBytes('ACGTACGTTAGCGCTTAACCGGTTAAGGCCTTAGCTAGCGCTAGCTAG');
  const rcComp = new Map<number, number>([
    [0x41, 0x54],
    [0x54, 0x41],
    [0x43, 0x47],
    [0x47, 0x43],
  ]);
  const rcStem = new Uint8Array(stem.length);
  for (let i = 0; i < stem.length; i++) {
    rcStem[i] = rcComp.get(stem[stem.length - 1 - i])!;
  }
  const spacer = utf8ToBytes('N');
  const hairpin = new Uint8Array(stem.length + 1 + rcStem.length);
  hairpin.set(stem, 0);
  hairpin.set(spacer, stem.length);
  hairpin.set(rcStem, stem.length + 1);

  const encStd = encodeE10(hairpin, { allowDnaRc: false });
  const encRc = encodeE10(hairpin, { allowDnaRc: true });

  assert.ok(
    encRc.bytes.length < encStd.bytes.length,
    `expected E10-RC (${encRc.bytes.length}) < E10 (${encStd.bytes.length})`,
  );
  const dec = decodeE10(encRc.bytes);
  assert.equal(dec.sha256Verified, true);
  assert.equal(bytesEqual(dec.bytes, hairpin), true);
});

test('E10 round-trips 100 random binary payloads (including injected palindromes)', () => {
  const rng = createPrng(0x77778888);
  for (let t = 0; t < 100; t++) {
    const len = Math.floor(rng() * 600);
    const data = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      data[i] = Math.floor(rng() * 256);
    }
    if (len > 30 && t % 2 === 0) {
      const half = 8 + Math.floor(rng() * Math.min(20, (len - 10) >> 1));
      const pos = Math.floor(rng() * (len - half * 2));
      for (let k = 0; k < half; k++) {
        data[pos + half * 2 - 1 - k] = data[pos + k];
      }
    }
    const enc = encodeE10(data, { allowDnaRc: t % 3 === 0, maxPasses: 4 });
    const dec = decodeE10(enc.bytes);
    assert.equal(bytesEqual(dec.bytes, data), true, `trial ${t}`);
  }
});

test('E10 decoder strictly rejects corrupted, truncated, tampered, and hostile buffers', () => {
  const orig = utf8ToBytes('ABRACADABRA_PALINDROME_EMORDNILAP_END');
  const enc = encodeE10(orig, { allowDnaRc: false, maxPasses: 4 });

  // Too short
  assert.throws(() => decodeE10(new Uint8Array(10)), /too small/);

  // Bad magic
  const badMagic = enc.bytes.slice();
  badMagic[0] = 0x58;
  assert.throws(() => decodeE10(badMagic), /magic/);

  // Unsupported flag bits
  const badFlag = enc.bytes.slice();
  badFlag[4] = 0x80;
  assert.throws(() => decodeE10(badFlag), /flag/);

  // Excessive pass count
  const badPass = enc.bytes.slice();
  badPass[5] = 99;
  assert.throws(() => decodeE10(badPass), /pass count/);

  // Flip payload byte -> SHA-256 mismatch detected by both decodeE10 and verifyE10Container
  const flippedPayload = enc.bytes.slice();
  flippedPayload[E10_HEADER_BYTES + 4] ^= 0x01;
  assert.throws(() => decodeE10(flippedPayload), /SHA-256/);
  const check = verifyE10Container(flippedPayload);
  assert.equal(check.sha256Verified, false);
  assert.equal(check.validFormat, true);

  // Flip trailer SHA-256 byte
  const flippedTrailer = enc.bytes.slice();
  flippedTrailer[flippedTrailer.length - 1] ^= 0x01;
  assert.throws(() => decodeE10(flippedTrailer), /SHA-256/);

  // Crafted RC token without DNA-RC flag set
  const fakeHeader = new Uint8Array(E10_HEADER_BYTES + 4 + 32);
  fakeHeader.set([0x45, 0x31, 0x30, 0x01, 0x00, 0x01, 0, 0, 0, 4], 0);
  fakeHeader.set([0x04, 0x02, 0x41, 0x43], E10_HEADER_BYTES); // RC_EVEN len=2 "AC"
  assert.throws(() => decodeE10(fakeHeader), /DNA-RC flag/);

  // Crafted RC token with non-DNA byte
  const fakeNonDna = fakeHeader.slice();
  fakeNonDna[4] = 0x01; // enable DNA-RC
  fakeNonDna[E10_HEADER_BYTES + 2] = 0x5a; // 'Z' is not ACGT
  assert.throws(() => decodeE10(fakeNonDna), /non-DNA/);
});
