import type {
  ManacherMetrics,
  ManacherTraceResult,
  ManacherTraceStep,
  MatchMode,
  PalindromeInterval,
} from './types.ts';

/**
 * DNA Watson-Crick complement lookup table (case-preserving involution).
 * For any byte x where COMPLEMENT_TABLE[x] >= 0:
 *   COMPLEMENT_TABLE[COMPLEMENT_TABLE[x]] === x.
 * Non-DNA bytes map to -1.
 */
const DNA_COMPLEMENT = new Int16Array(256).fill(-1);
DNA_COMPLEMENT[0x41] = 0x54; // A -> T
DNA_COMPLEMENT[0x54] = 0x41; // T -> A
DNA_COMPLEMENT[0x43] = 0x47; // C -> G
DNA_COMPLEMENT[0x47] = 0x43; // G -> C
DNA_COMPLEMENT[0x61] = 0x74; // a -> t
DNA_COMPLEMENT[0x74] = 0x61; // t -> a
DNA_COMPLEMENT[0x63] = 0x67; // c -> g
DNA_COMPLEMENT[0x67] = 0x63; // g -> c

export function dnaComplementByte(b: number): number {
  return b >= 0 && b < 256 ? DNA_COMPLEMENT[b] : -1;
}

export function isDnaByte(b: number): boolean {
  return b >= 0 && b < 256 && DNA_COMPLEMENT[b] !== -1;
}

export function isDnaComplementPair(a: number, b: number): boolean {
  return dnaComplementByte(a) === b && b !== -1;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export interface RawManacherBytesResult {
  /** Radius array P of length 2n + 3 on the virtual sentinel string `^#b0#b1#...#b(n-1)#$` */
  radii: Int32Array;
  /** Exact number of data-byte comparisons performed */
  comparisons: number;
  /** Length of the input byte array */
  length: number;
  mode: MatchMode;
}

/**
 * Exact O(n) time, O(n) space Manacher's algorithm on raw Uint8Array bytes.
 * Never allocates a 2n+3 string array — uses virtual sentinel indexing directly.
 *
 * Transformed coordinate system:
 *   index 0           = '^' (left guard)
 *   index 2n + 2      = '$' (right guard)
 *   odd index 2k + 1  = '#' (even palindrome separator)
 *   even index 2k + 2 = bytes[k]
 *
 * For any center i in [1..2n+1], P[i] equals the exact length in original bytes
 * of the maximal palindrome centered at i, with half-open byte bounds:
 *   start = (i - 1 - P[i]) >> 1
 *   end   = start + P[i]
 *
 * For mode === 'dna-rc', Watson-Crick complementation is a symmetric involution,
 * so Manacher's mirror lemma holds identically. Odd-length centers trivially allow
 * any single spacer byte at the center (radius >= 1).
 */
export function runManacherBytes(
  bytes: Uint8Array,
  mode: MatchMode = 'exact',
): RawManacherBytesResult {
  const n = bytes.length;
  const m = 2 * n + 3;
  const P = new Int32Array(m);

  if (n === 0) {
    return { radii: P, comparisons: 0, length: 0, mode };
  }

  let C = 0;
  let R = 0;
  let comparisons = 0;
  const isDnaRc = mode === 'dna-rc';

  for (let i = 1; i < m - 1; i++) {
    const mirror = 2 * C - i;
    let skipExpand = false;
    if (i < R) {
      const rem = R - i;
      const mirR = P[mirror];
      const limit = mirR < rem ? mirR : rem;
      // For Watson-Crick DNA reverse complement (anti-reflexive involution: A != T, C != G),
      // an odd character center C is unpaired. If the mirrored span crosses C (limit > i - C - 1),
      // verify the single pair touching C before inheriting the full mirror bound.
      // This preserves both exactness AND strict O(n) worst-case complexity.
      const hitCenterRad = i - C - 1;
      if (isDnaRc && (C & 1) === 0 && limit > hitCenterRad) {
        const bLeft = bytes[(C >> 1) - 1];
        const bRight = bytes[((2 * i - C) >> 1) - 1];
        comparisons++;
        if (DNA_COMPLEMENT[bLeft] === bRight && bRight !== -1) {
          P[i] = limit;
        } else {
          P[i] = hitCenterRad;
          skipExpand = true;
        }
      } else {
        P[i] = limit;
      }
    }

    // Expand around i using virtual sentinel indexing
    while (!skipExpand) {
      const left = i - 1 - P[i];
      const right = i + 1 + P[i];
      if (left <= 0 || right >= m - 1) {
        break;
      }
      // Both positions share identical parity because left + right = 2*i (even).
      // Odd indices are virtual '#' separators and always match without touching bytes.
      if ((left & 1) === 1) {
        P[i]++;
        continue;
      }

      const bLeft = bytes[(left >> 1) - 1];
      const bRight = bytes[(right >> 1) - 1];
      comparisons++;
      const matched = isDnaRc ? DNA_COMPLEMENT[bLeft] === bRight && bRight !== -1 : bLeft === bRight;
      if (matched) {
        P[i]++;
      } else {
        break;
      }
    }

    if (i + P[i] > R) {
      C = i;
      R = i + P[i];
    }
  }

  return { radii: P, comparisons, length: n, mode };
}

/**
 * Extracts all maximal palindrome intervals with length >= minLength from a Manacher radii array.
 * Guaranteed O(n) time and at most 2n - 1 intervals.
 */
export function extractIntervalsFromRadii(
  radii: Int32Array | number[],
  mode: MatchMode,
  minLength = 2,
): PalindromeInterval[] {
  const m = radii.length;
  const intervals: PalindromeInterval[] = [];
  for (let i = 1; i < m - 1; i++) {
    const len = radii[i];
    if (len >= minLength) {
      const start = (i - 1 - len) >> 1;
      intervals.push({
        start,
        end: start + len,
        length: len,
        transformedCenter: i,
        isEven: (i & 1) === 1,
        halfLength: len >> 1,
        mode,
      });
    }
  }
  return intervals;
}

/**
 * Exact O(n^2) brute-force expand-around-center oracle used to verify Manacher
 * parity in unit tests and measure true empirical comparison counts.
 */
export function bruteForceManacherBytes(
  bytes: Uint8Array,
  mode: MatchMode = 'exact',
): RawManacherBytesResult {
  const n = bytes.length;
  const m = 2 * n + 3;
  const P = new Int32Array(m);

  if (n === 0) {
    return { radii: P, comparisons: 0, length: 0, mode };
  }

  let comparisons = 0;
  const isDnaRc = mode === 'dna-rc';

  for (let i = 1; i < m - 1; i++) {
    let rad = 0;
    while (true) {
      const left = i - 1 - rad;
      const right = i + 1 + rad;
      if (left <= 0 || right >= m - 1) {
        break;
      }
      if ((left & 1) === 1) {
        rad++;
        continue;
      }
      const bLeft = bytes[(left >> 1) - 1];
      const bRight = bytes[(right >> 1) - 1];
      comparisons++;
      const matched = isDnaRc ? DNA_COMPLEMENT[bLeft] === bRight && bRight !== -1 : bLeft === bRight;
      if (matched) {
        rad++;
      } else {
        break;
      }
    }
    P[i] = rad;
  }

  return { radii: P, comparisons, length: n, mode };
}

/**
 * Computes exact palindrome structure metrics on a byte array.
 * Uses a difference array for O(n) union coverage computation (never double-counts).
 */
export function analyzePalindromeMetrics(
  bytes: Uint8Array,
  mode: MatchMode = 'exact',
  minLength = 4,
): ManacherMetrics {
  const start = nowMs();
  const n = bytes.length;

  if (n === 0) {
    return {
      inputLength: 0,
      mode,
      maximalCount: 0,
      longest: null,
      unionCoverageRatio: 0,
      coveredBytes: 0,
      overlappingRadiusPerElement: 0,
      comparisons: 0,
      bruteForceEstimateComparisons: 0,
      durationMs: 0,
      minLength,
    };
  }

  const raw = runManacherBytes(bytes, mode);
  const intervals = extractIntervalsFromRadii(raw.radii, mode, minLength);
  const durationMs = Math.max(0, nowMs() - start);

  // Difference array gives exact union coverage in O(n) with zero sorting
  const diff = new Int32Array(n + 1);
  let longest: PalindromeInterval | null = null;

  for (let k = 0; k < intervals.length; k++) {
    const iv = intervals[k];
    diff[iv.start]++;
    diff[iv.end]--;
    if (!longest || iv.length > longest.length) {
      longest = iv;
    }
  }

  let coveredBytes = 0;
  let active = 0;
  for (let i = 0; i < n; i++) {
    active += diff[i];
    if (active > 0) coveredBytes++;
  }

  // Sum of radii for all centers with length >= 2 (explicitly labeled as overlapping mass)
  let overlappingMass = 0;
  for (let i = 1; i < raw.radii.length - 1; i++) {
    if (raw.radii[i] >= 2) {
      overlappingMass += raw.radii[i];
    }
  }

  // Exact brute-force comparison count is only computed directly for small inputs (<= 4096B)
  // to avoid O(n^2) stalls; larger inputs report the exact O(n^2) sum-of-radii + mismatches bound.
  let bruteForceEstimateComparisons: number;
  if (n <= 4096) {
    bruteForceEstimateComparisons = bruteForceManacherBytes(bytes, mode).comparisons;
  } else {
    // Every center i expands floor(P[i]/2) matches plus up to 1 mismatch if within bounds
    let sum = 0;
    for (let i = 1; i < raw.radii.length - 1; i++) {
      const r = raw.radii[i];
      sum += r >> 1;
      const left = i - 1 - r;
      const right = i + 1 + r;
      if (left > 0 && right < raw.radii.length - 1 && (left & 1) === 0) {
        sum += 1;
      } else if (left > 0 && right < raw.radii.length - 1) {
        sum += 0;
      }
    }
    bruteForceEstimateComparisons = sum;
  }

  return {
    inputLength: n,
    mode,
    maximalCount: intervals.length,
    longest,
    unionCoverageRatio: coveredBytes / n,
    coveredBytes,
    overlappingRadiusPerElement: overlappingMass / n,
    comparisons: raw.comparisons,
    bruteForceEstimateComparisons,
    durationMs,
    minLength,
  };
}

function dnaComplementChar(ch: string): string | null {
  switch (ch) {
    case 'A':
      return 'T';
    case 'T':
      return 'A';
    case 'C':
      return 'G';
    case 'G':
      return 'C';
    case 'a':
      return 't';
    case 't':
      return 'a';
    case 'c':
      return 'g';
    case 'g':
      return 'c';
    default:
      return null;
  }
}

function matchTokens(a: string, b: string, mode: MatchMode): boolean {
  if (mode === 'dna-rc') {
    const comp = dnaComplementChar(a);
    return comp !== null && comp === b;
  }
  return a === b;
}

/**
 * Generates an exact step-by-step Manacher trace over Unicode code points for
 * interactive visualization (Play/Pause/Step). Safely bounded to `maxTokens` (default 64)
 * so the visualizer remains 60fps and readable.
 */
export function traceManacherText(
  input: string,
  mode: MatchMode = 'exact',
  maxTokens = 64,
): ManacherTraceResult {
  const allTokens = Array.from(input);
  const originalLength = allTokens.length;
  const truncated = originalLength > maxTokens;
  const tokens = truncated ? allTokens.slice(0, maxTokens) : allTokens;
  const n = tokens.length;
  const m = 2 * n + 3;
  const P = new Array<number>(m).fill(0);
  const steps: ManacherTraceStep[] = [];

  if (n === 0) {
    return {
      tokens,
      mode,
      steps,
      finalRadii: P,
      intervals: [],
      totalComparisons: 0,
      bruteForceComparisons: 0,
      truncated,
      originalLength,
    };
  }

  let C = 0;
  let R = 0;
  let totalComparisons = 0;

  for (let i = 1; i < m - 1; i++) {
    const prevC = C;
    const prevR = R;
    const mirror = i < R ? 2 * C - i : null;
    let initialRadius = 0;
    let stepComparisons = 0;
    let expandedPastMirror = false;
    let skipExpand = false;
    let rcCenterGuardNote = '';

    if (mirror !== null) {
      const limit = Math.min(R - i, P[mirror]);
      const hitCenterRad = i - C - 1;
      if (mode === 'dna-rc' && (C & 1) === 0 && limit > hitCenterRad) {
        stepComparisons++;
        totalComparisons++;
        const ok = matchTokens(tokens[(C >> 1) - 1], tokens[((2 * i - C) >> 1) - 1], mode);
        if (ok) {
          initialRadius = limit;
          rcCenterGuardNote = ` Crossed unpaired DNA-RC center C=${C}; verified bridge pair matched, kept P[${i}]=${limit}.`;
        } else {
          initialRadius = hitCenterRad;
          skipExpand = true;
          rcCenterGuardNote = ` Crossed unpaired DNA-RC center C=${C}; bridge pair failed, clamped P[${i}]=${hitCenterRad}.`;
        }
      } else {
        initialRadius = limit;
      }
      P[i] = initialRadius;
    }

    while (!skipExpand) {
      const left = i - 1 - P[i];
      const right = i + 1 + P[i];
      if (left <= 0 || right >= m - 1) break;

      if ((left & 1) === 1) {
        P[i]++;
        continue;
      }

      const tl = tokens[(left >> 1) - 1];
      const tr = tokens[(right >> 1) - 1];
      stepComparisons++;
      totalComparisons++;

      if (matchTokens(tl, tr, mode)) {
        P[i]++;
        if (P[i] > initialRadius) {
          expandedPastMirror = true;
        }
      } else {
        break;
      }
    }

    const updatedBounds = i + P[i] > R;
    if (updatedBounds) {
      C = i;
      R = i + P[i];
    }

    const isSep = (i & 1) === 1;
    const centerLabel = isSep
      ? `gap #${(i - 1) >> 1}`
      : `'${tokens[(i >> 1) - 1]}' @ ${(i >> 1) - 1}`;

    let note = '';
    if (mirror !== null) {
      note =
        `i=${i} (${centerLabel}) is inside [2C−R, R] with mirror ${mirror} (P[${mirror}]=${P[mirror]}). ` +
        `Seeded P[${i}]=${initialRadius}.${rcCenterGuardNote}`;
      if (skipExpand) {
        note += ` Stopped at guard (${stepComparisons} cmp).`;
      } else if (expandedPastMirror) {
        note += ` Expanded past mirror to P[${i}]=${P[i]} (${stepComparisons} cmp).`;
      } else {
        note += ` Mirror bound held at P[${i}]=${P[i]} (${stepComparisons} cmp).`;
      }
    } else {
      note = `i=${i} (${centerLabel}) is at/beyond R=${prevR}; expanded from 0 to P[${i}]=${P[i]} (${stepComparisons} cmp).`;
    }
    if (updatedBounds) {
      note += ` New rightmost reach: C=${C}, R=${R}.`;
    }

    steps.push({
      step: i - 1,
      i,
      c: prevC,
      r: prevR,
      mirror,
      initialRadius,
      finalRadius: P[i],
      stepComparisons,
      totalComparisons,
      updatedBounds,
      nextC: C,
      nextR: R,
      radii: P.slice(),
      note,
      expandedPastMirror,
    });
  }

  // Exact brute-force comparison count over same tokens
  let bruteForceComparisons = 0;
  for (let i = 1; i < m - 1; i++) {
    let rad = 0;
    while (true) {
      const left = i - 1 - rad;
      const right = i + 1 + rad;
      if (left <= 0 || right >= m - 1) break;
      if ((left & 1) === 1) {
        rad++;
        continue;
      }
      bruteForceComparisons++;
      if (matchTokens(tokens[(left >> 1) - 1], tokens[(right >> 1) - 1], mode)) {
        rad++;
      } else {
        break;
      }
    }
  }

  return {
    tokens,
    mode,
    steps,
    finalRadii: P,
    intervals: extractIntervalsFromRadii(P, mode, 2),
    totalComparisons,
    bruteForceComparisons,
    truncated,
    originalLength,
  };
}
