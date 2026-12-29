import assert from 'node:assert/strict';
import test from 'node:test';
import { createPrng } from '../core/corpora.ts';
import { utf8ToBytes } from '../core/entropy.ts';
import {
  analyzePalindromeMetrics,
  bruteForceManacherBytes,
  extractIntervalsFromRadii,
  isDnaComplementPair,
  runManacherBytes,
  traceManacherText,
} from '../core/manacher.ts';

test('Manacher exact mode matches O(n^2) brute force on edge cases', () => {
  const cases: Uint8Array[] = [
    new Uint8Array(0),
    new Uint8Array([42]),
    new Uint8Array([7, 7]),
    new Uint8Array([7, 8]),
    utf8ToBytes('aba'),
    utf8ToBytes('abba'),
    utf8ToBytes('racecar'),
    utf8ToBytes('aaaaaaaaaa'),
    utf8ToBytes('abababababa'),
    new Uint8Array([0, 255, 128, 128, 255, 0, 1, 2, 1]),
  ];

  for (const input of cases) {
    const fast = runManacherBytes(input, 'exact');
    const brute = bruteForceManacherBytes(input, 'exact');
    assert.deepEqual(Array.from(fast.radii), Array.from(brute.radii));

    // Verify every extracted interval is genuinely palindromic
    const intervals = extractIntervalsFromRadii(fast.radii, 'exact', 1);
    for (const iv of intervals) {
      assert.equal(iv.end - iv.start, iv.length);
      for (let k = 0; k < iv.length >> 1; k++) {
        assert.equal(input[iv.start + k], input[iv.end - 1 - k]);
      }
    }
  }
});

test('Manacher exact mode matches brute force across 200 seeded random arrays', () => {
  const rng = createPrng(0x1337c0de);
  for (let trial = 0; trial < 200; trial++) {
    const alphabet = 1 + (trial % 6); // small alphabets produce heavy overlap!
    const len = Math.floor(rng() * 80);
    const data = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      data[i] = Math.floor(rng() * alphabet);
    }
    const fast = runManacherBytes(data, 'exact');
    const brute = bruteForceManacherBytes(data, 'exact');
    assert.deepEqual(Array.from(fast.radii), Array.from(brute.radii), `trial ${trial}`);
    // Linear comparison bound check: Manacher <= 2*n comparisons in worst case
    assert.ok(
      fast.comparisons <= Math.max(2 * len, 0) + len,
      `comparisons ${fast.comparisons} exceeded linear bound for n=${len}`,
    );
  }
});

test('Manacher DNA reverse-complement mode matches brute force and detects restriction sites', () => {
  const ecoRI = utf8ToBytes('GAATTC');
  const bamHI = utf8ToBytes('GGATCC');
  const hairpin = utf8ToBytes('ACGTACGNNCGTACGT');
  const spacer = utf8ToBytes('GAAXTTC');
  const softMasked = utf8ToBytes('gaattc');
  const notRc = utf8ToBytes('AAAA');

  for (const input of [ecoRI, bamHI, hairpin, spacer, softMasked, notRc, new Uint8Array(0)]) {
    const fast = runManacherBytes(input, 'dna-rc');
    const brute = bruteForceManacherBytes(input, 'dna-rc');
    assert.deepEqual(Array.from(fast.radii), Array.from(brute.radii));

    const intervals = extractIntervalsFromRadii(fast.radii, 'dna-rc', 2);
    for (const iv of intervals) {
      for (let k = 0; k < iv.length >> 1; k++) {
        assert.equal(isDnaComplementPair(input[iv.start + k], input[iv.end - 1 - k]), true);
      }
    }
  }

  assert.equal(analyzePalindromeMetrics(ecoRI, 'dna-rc', 6).longest?.length, 6);
  assert.equal(analyzePalindromeMetrics(spacer, 'dna-rc', 6).longest?.length, 7);
  assert.equal(analyzePalindromeMetrics(softMasked, 'dna-rc', 6).longest?.length, 6);
  assert.equal(analyzePalindromeMetrics(notRc, 'dna-rc', 2).maximalCount, 0);

  // 200 random mixed DNA + non-DNA trials
  const rng = createPrng(0xd4a9c);
  const alphabet = utf8ToBytes('ACGTacgtNXZ01');
  for (let trial = 0; trial < 200; trial++) {
    const len = Math.floor(rng() * 80);
    const data = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      data[i] = alphabet[Math.floor(rng() * alphabet.length)];
    }
    const fast = runManacherBytes(data, 'dna-rc');
    const brute = bruteForceManacherBytes(data, 'dna-rc');
    assert.deepEqual(Array.from(fast.radii), Array.from(brute.radii), `dna trial ${trial}`);
  }
});

test('Manacher metrics produce bounded [0, 1] coverage and exact large-n brute-force comparison formula', () => {
  const repeated = new Uint8Array(4500).fill(0x61); // 'a' * 4500 (> 4096 branch)
  const metrics = analyzePalindromeMetrics(repeated, 'exact', 4);
  assert.equal(metrics.unionCoverageRatio, 1);
  assert.equal(metrics.coveredBytes, 4500);
  assert.ok(metrics.overlappingRadiusPerElement > 1); // overlapping mass explicitly allowed > 1
  assert.ok(Number.isFinite(metrics.comparisons));
  assert.ok(Number.isFinite(metrics.bruteForceEstimateComparisons));
  assert.ok(metrics.comparisons < metrics.bruteForceEstimateComparisons);

  // Verify the O(n) brute-force formula matches actual bruteForceManacherBytes exactly on n=300
  const rng = createPrng(0xabcdef);
  const sample = new Uint8Array(300);
  for (let i = 0; i < sample.length; i++) sample[i] = Math.floor(rng() * 3);
  const raw = runManacherBytes(sample, 'exact');
  const brute = bruteForceManacherBytes(sample, 'exact');
  let formulaCount = 0;
  for (let i = 1; i < raw.radii.length - 1; i++) {
    const r = raw.radii[i];
    formulaCount += r >> 1;
    const left = i - 1 - r;
    const right = i + 1 + r;
    if (left > 0 && right < raw.radii.length - 1 && (left & 1) === 0) {
      formulaCount += 1;
    }
  }
  assert.equal(formulaCount, brute.comparisons);
});

test('traceManacherText produces valid trace parity including Unicode code points', () => {
  const trace = traceManacherText('abacaba', 'exact', 32);
  assert.equal(trace.steps.length, 2 * 7 + 1);
  assert.equal(trace.truncated, false);
  const raw = runManacherBytes(utf8ToBytes('abacaba'), 'exact');
  assert.deepEqual(trace.finalRadii, Array.from(raw.radii));

  // Emoji palindrome (multi-UTF-16 surrogate pairs)
  const emoji = '🔥🌊⭐🌊🔥';
  const eTrace = traceManacherText(emoji, 'exact', 32);
  assert.equal(eTrace.tokens.length, 5);
  assert.equal(eTrace.intervals.some((iv) => iv.length === 5), true);

  // Truncation safety cap
  const longTrace = traceManacherText('a'.repeat(120), 'exact', 32);
  assert.equal(longTrace.truncated, true);
  assert.equal(longTrace.tokens.length, 32);
  assert.equal(longTrace.originalLength, 120);
});

test('DNA-RC Manacher & trace match brute force on high-overlap binary AT sequences', () => {
  const rng = createPrng(0x2a7b2a7b);
  const pairAlpha = [0x41, 0x54]; // Only A and T -> maximal overlapping RC palindromes!
  for (let trial = 0; trial < 300; trial++) {
    const len = 1 + Math.floor(rng() * 50);
    const data = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      data[i] = pairAlpha[Math.floor(rng() * 2)];
    }
    const fast = runManacherBytes(data, 'dna-rc');
    const brute = bruteForceManacherBytes(data, 'dna-rc');
    assert.deepEqual(Array.from(fast.radii), Array.from(brute.radii), `AT trial ${trial}`);

    // Verify traceManacherText parity on first 40 trials
    if (trial < 40) {
      const str = String.fromCharCode(...data);
      const trace = traceManacherText(str, 'dna-rc', 64);
      assert.deepEqual(trace.finalRadii, Array.from(brute.radii), `AT trace trial ${trial}`);
      assert.equal(trace.bruteForceComparisons, brute.comparisons, `AT trace cmp ${trial}`);
    }
  }
});
