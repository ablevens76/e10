
import { BenchmarkMetrics, FileType, CompressionResult } from '../types';

// Physical Constant: Landauer Limit at 300K (approx)
// k_B * T * ln(2) = 1.38e-23 * 300 * 0.693 = ~2.87e-21 Joules per bit
export const LANDAUER_LIMIT_J_PER_BIT = 2.87e-21; 

/**
 * Calculates Shannon Entropy of a string (bits per byte).
 */
export const calculateEntropy = (data: string): number => {
  const len = data.length;
  if (len === 0) return 0;

  const frequencies = new Map<string, number>();
  for (const char of data) {
    frequencies.set(char, (frequencies.get(char) || 0) + 1);
  }

  let entropy = 0;
  for (const count of frequencies.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }

  return entropy;
};

/**
 * Runs Manacher's Algorithm to find palindrome density.
 */
export const calculatePalindromeDensity = (data: string): number => {
  if (data.length === 0) return 0;
  
  const T = ['^'];
  for (const char of data) {
    T.push('#', char);
  }
  T.push('#', '$');
  
  const n = T.length;
  const P = new Array(n).fill(0);
  let C = 0; 
  let R = 0; 

  for (let i = 1; i < n - 1; i++) {
    const i_mirror = 2 * C - i; 
    
    if (R > i) {
      P[i] = Math.min(R - i, P[i_mirror]);
    }

    while (T[i + 1 + P[i]] === T[i - 1 - P[i]]) {
      P[i]++;
    }

    if (i + P[i] > R) {
      C = i;
      R = i + P[i];
    }
  }

  let totalPalindromeMass = 0;
  for (const radius of P) {
    if (radius > 1) {
      totalPalindromeMass += radius;
    }
  }

  return totalPalindromeMass / data.length;
};

/**
 * Native Browser Gzip
 */
export const measureBrowserGzip = async (text: string): Promise<BenchmarkMetrics> => {
  const start = performance.now();
  
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const response = new Response(stream);
    const blob = await response.blob();
    const end = performance.now();

    return {
      algorithm: 'Gzip (Native)',
      compressedSize: blob.size,
      ratio: parseFloat((text.length / blob.size).toFixed(2)),
      speedMbS: parseFloat(((text.length / 1024 / 1024) / ((end - start) / 1000)).toFixed(2)),
      isSimulated: false
    };
  } catch (e) {
    return {
      algorithm: 'Gzip (Est)',
      compressedSize: Math.floor(text.length * 0.6),
      ratio: 1.6,
      speedMbS: 50,
      isSimulated: true
    };
  }
};

/**
 * Zstd / LZ4 Estimator (until WASM is implemented)
 */
export const estimateCompetitors = (size: number, entropy: number, type: string): { zstd: BenchmarkMetrics, lz4: BenchmarkMetrics } => {
  // Zstd Heuristic
  let zstdRatio = 1.0;
  if (entropy < 2) zstdRatio = 8.0;
  else if (entropy < 4) zstdRatio = 4.5;
  else if (entropy < 6) zstdRatio = 2.2;
  else zstdRatio = 1.05;
  
  // LZ4 Heuristic
  let lz4Ratio = zstdRatio * 0.75;
  if (lz4Ratio < 1) lz4Ratio = 1.0;

  return {
    zstd: {
      algorithm: 'Zstd (Sim)',
      compressedSize: Math.floor(size / zstdRatio),
      ratio: parseFloat(zstdRatio.toFixed(2)),
      speedMbS: 400,
      isSimulated: true
    },
    lz4: {
      algorithm: 'LZ4',
      compressedSize: Math.floor(size / lz4Ratio),
      ratio: parseFloat(lz4Ratio.toFixed(2)),
      speedMbS: 800,
      isSimulated: true
    }
  };
};

/**
 * Gets Zstd Fallback metrics (Smart Estimate)
 */
export const getZstdFallbackMetrics = (size: number, entropy: number, realGzipRatio: number): BenchmarkMetrics => {
    let zstdHeuristic = 1.02;
    if (entropy < 2) zstdHeuristic = 8.0;
    else if (entropy < 4) zstdHeuristic = 4.5;
    else if (entropy < 6) zstdHeuristic = 2.2;
    
    // Smart Router Rule: Zstd should generally be better than Gzip.
    // If our heuristic is lower than actual Gzip, bump it up.
    if (zstdHeuristic < realGzipRatio) {
        zstdHeuristic = realGzipRatio * 1.05;
    }

    return {
        algorithm: 'Zstd-Fallback',
        compressedSize: Math.floor(size / zstdHeuristic),
        ratio: parseFloat(zstdHeuristic.toFixed(2)),
        speedMbS: 350,
        isSimulated: true
    };
};

/**
 * REAL E10 ENGINE (Shadow Mode)
 * Uses O(N) Manacher to find all maximal palindromes, then uses a greedy interval
 * packing strategy to determine exact structure vs residue bytes.
 */
export const runRealE10Compression = (
  data: string
): { 
  metrics: BenchmarkMetrics; 
  structureAnalysis: CompressionResult['structureAnalysis'];
} => {
  
  const start = performance.now();
  const n = data.length;
  if (n === 0) {
     return {
         metrics: { algorithm: 'E10 (Forced)', compressedSize: 0, ratio: 0, speedMbS: 0, isSimulated: false },
         structureAnalysis: { totalSize: 0, palindromeMetadataBytes: 0, residueBytes: 0, structurePercentage: 0 }
     };
  }

  // 1. Manacher's Algorithm
  const T = ['^'];
  for (const char of data) T.push('#', char);
  T.push('#', '$');
  const m = T.length;
  const P = new Array(m).fill(0);
  let C = 0, R = 0;

  for (let i = 1; i < m - 1; i++) {
    const i_mirror = 2 * C - i;
    if (R > i) P[i] = Math.min(R - i, P[i_mirror]);
    while (T[i + 1 + P[i]] === T[i - 1 - P[i]]) P[i]++;
    if (i + P[i] > R) {
      C = i;
      R = i + P[i];
    }
  }

  // 2. Extract Intervals (Start, End) from P
  interface Interval { start: number; end: number; length: number; }
  const intervals: Interval[] = [];
  const MIN_PALINDROME_LEN = 6; // Minimum length to be worth compressing (overhead approx 4 bytes)

  for (let i = 1; i < m - 1; i++) {
      const radius = P[i];
      // Radius represents # of characters in the original string (since T includes #)
      // Center in original string is roughly (i - 2) / 2
      if (radius >= MIN_PALINDROME_LEN) {
          const center = (i - 1) / 2; 
          // Length is equal to P[i] in original string
          const start = Math.ceil(center - radius / 2);
          const end = Math.floor(center + radius / 2); // exclusive in JS slice
          intervals.push({ start, end, length: radius });
      }
  }

  // 3. Greedy Interval Packing (Simplify structure calculation)
  // Sort by start time
  intervals.sort((a, b) => a.start - b.start);

  let coveredBytes = 0;
  let metadataCount = 0;
  let currentEnd = -1;

  // Very basic merge logic to count unique covered bytes
  for (const interval of intervals) {
      if (interval.start >= currentEnd) {
          // New non-overlapping interval
          coveredBytes += (interval.end - interval.start);
          metadataCount++;
          currentEnd = interval.end;
      } else if (interval.end > currentEnd) {
          // Overlap but extends further
          coveredBytes += (interval.end - currentEnd);
          // We don't increment metadataCount here for simplicity of this specific metric, 
          // assuming merged storage, but strictly we might.
          currentEnd = interval.end;
      }
  }

  // 4. Calculate Sizes
  const structureBytes = coveredBytes;
  const residueBytes = n - structureBytes;
  
  // E10 Metadata Cost: 
  // 4 bytes per palindrome interval (2 bytes position + 2 bytes length)
  const palindromeMetadataBytes = metadataCount * 4; 
  
  const compressedSize = residueBytes + palindromeMetadataBytes;
  const ratio = n / compressedSize;
  
  const end = performance.now();
  const speed = (n / 1024 / 1024) / ((end - start) / 1000);

  return {
    metrics: {
      algorithm: 'E10 (Forced)',
      compressedSize: Math.max(compressedSize, 1), // Prevent div by zero
      ratio: parseFloat(ratio.toFixed(2)),
      speedMbS: parseFloat(speed.toFixed(2)),
      isSimulated: false
    },
    structureAnalysis: {
      totalSize: n,
      palindromeMetadataBytes,
      residueBytes,
      structurePercentage: parseFloat(((structureBytes / n) * 100).toFixed(1))
    }
  };
};

export const calculateLandauerEnergy = (bytes: number): number => {
  const bits = bytes * 8;
  return bits * LANDAUER_LIMIT_J_PER_BIT;
};
