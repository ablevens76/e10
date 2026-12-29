import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeGzip,
  decodeLzss,
  decodeRle,
  encodeGzip,
  encodeLzss,
  encodeRle,
  isGzipStreamSupported,
} from '../core/competitors.ts';
import { createPrng } from '../core/corpora.ts';
import { utf8ToBytes } from '../core/entropy.ts';
import { bytesEqual } from '../core/sha256.ts';

test('RLE, LZSS, and Gzip round-trip losslessly across edge & random cases', async () => {
  const rng = createPrng(0x2026cafe);
  const rand2k = new Uint8Array(2048);
  for (let i = 0; i < rand2k.length; i++) rand2k[i] = Math.floor(rng() * 256);

  const repeating = utf8ToBytes('abc'.repeat(1500)); // overlapping LZSS self-match stress!
  const windowWrap = new Uint8Array(40000);
  for (let i = 0; i < windowWrap.length; i++) {
    windowWrap[i] = i < 20000 ? (i * 31) & 0xff : windowWrap[i - 20000];
  }

  const allCases: Uint8Array[] = [
    new Uint8Array(0),
    new Uint8Array([0]),
    new Uint8Array([255]),
    new Uint8Array([1, 1, 1, 2, 3, 4, 5, 5, 5, 5, 5]),
    new Uint8Array(500).fill(0xaa),
    rand2k,
    repeating,
    windowWrap,
  ];

  const gzipOk = isGzipStreamSupported();
  assert.equal(gzipOk, true, 'Node 24 should support CompressionStream("gzip")');

  for (const input of allCases) {
    const rleOut = decodeRle(encodeRle(input));
    assert.equal(bytesEqual(rleOut, input), true, `RLE mismatch len=${input.length}`);

    const lzOut = decodeLzss(encodeLzss(input));
    assert.equal(bytesEqual(lzOut, input), true, `LZSS mismatch len=${input.length}`);

    const gzOut = await decodeGzip(await encodeGzip(input));
    assert.equal(bytesEqual(gzOut, input), true, `Gzip mismatch len=${input.length}`);
  }
});

test('RLE and LZSS decoders reject truncated or malformed streams', () => {
  assert.throws(() => decodeRle(new Uint8Array([0x05, 0x01])), /truncated/);
  assert.throws(() => decodeRle(new Uint8Array([0x80])), /truncated/);

  assert.throws(() => decodeLzss(new Uint8Array([1, 2, 3])), /truncated header/);
  const badMagic = new Uint8Array(8);
  assert.throws(() => decodeLzss(badMagic), /invalid magic/);

  const badDist = new Uint8Array([0x4c, 0x5a, 0x53, 0x53, 0, 0, 0, 10, 0x01, 0x00, 0x05, 0x00]);
  assert.throws(() => decodeLzss(badDist), /invalid back-reference/);
});
