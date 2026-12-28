import type { EntropyStats } from './types.ts';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

export function utf8ToBytes(text: string): Uint8Array {
  return textEncoder.encode(text);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

/**
 * Computes exact byte-level order-0 Shannon entropy H0 and order-1 Markov
 * conditional entropy H1 = H(X_t | X_{t-1}) in bits per byte.
 */
export function calculateEntropy(bytes: Uint8Array): EntropyStats {
  const n = bytes.length;
  if (n === 0) {
    return {
      byteCount: 0,
      uniqueBytes: 0,
      shannonH0: 0,
      markovH1: 0,
      h1SampleSparse: true,
      theoreticalMinBytesH0: 0,
      theoreticalMaxRatioH0: null,
    };
  }

  const freq = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    freq[bytes[i]]++;
  }

  let h0 = 0;
  let uniqueBytes = 0;
  for (let b = 0; b < 256; b++) {
    const c = freq[b];
    if (c > 0) {
      uniqueBytes++;
      const p = c / n;
      h0 -= p * Math.log2(p);
    }
  }

  // Order-1 conditional entropy H(X_t | X_{t-1}) over adjacent byte pairs
  let h1 = 0;
  if (n >= 2) {
    const pairCount = n - 1;
    // Use sparse Map keyed by (prev << 8) | next to avoid allocating 256KB for tiny inputs
    const pairs = new Map<number, number>();
    const prevTotals = new Uint32Array(256);
    for (let i = 1; i < n; i++) {
      const prev = bytes[i - 1];
      const next = bytes[i];
      prevTotals[prev]++;
      const key = (prev << 8) | next;
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }

    for (const [key, count] of pairs) {
      const prev = key >>> 8;
      const pJoint = count / pairCount;
      const pCond = count / prevTotals[prev];
      h1 -= pJoint * Math.log2(pCond);
    }
  } else {
    h1 = 0;
  }

  // Guard floating-point negative zero
  const cleanH0 = Math.max(0, Math.min(8, h0));
  const cleanH1 = Math.max(0, Math.min(8, h1));
  const theoreticalMinBytesH0 = (n * cleanH0) / 8;
  const theoreticalMaxRatioH0 = cleanH0 > 0 ? 8 / cleanH0 : null;

  return {
    byteCount: n,
    uniqueBytes,
    shannonH0: cleanH0,
    markovH1: cleanH1,
    h1SampleSparse: n < 65536,
    theoreticalMinBytesH0,
    theoreticalMaxRatioH0,
  };
}
