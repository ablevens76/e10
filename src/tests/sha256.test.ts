import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { utf8ToBytes } from '../core/entropy.ts';
import { sha256Hex, sha256HexAsync } from '../core/sha256.ts';
import { createPrng } from '../core/corpora.ts';

test('SHA-256 matches official NIST test vectors', () => {
  assert.equal(
    sha256Hex(new Uint8Array(0)),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(
    sha256Hex(utf8ToBytes('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    sha256Hex(utf8ToBytes('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

test('SHA-256 matches node:crypto and WebCrypto across block boundaries', async () => {
  const rng = createPrng(0x54a256);
  const lengths = [0, 1, 2, 54, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1024, 4099];
  for (const len of lengths) {
    const buf = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      buf[i] = Math.floor(rng() * 256);
    }
    const expected = createHash('sha256').update(buf).digest('hex');
    assert.equal(sha256Hex(buf), expected, `pure-TS mismatch at length ${len}`);
    assert.equal(await sha256HexAsync(buf), expected, `WebCrypto mismatch at length ${len}`);
  }
});
