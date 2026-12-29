export type MatchMode = 'exact' | 'dna-rc';

export type E10TokenKind = 'LITERAL' | 'PAL_EVEN' | 'PAL_ODD' | 'RC_EVEN' | 'RC_ODD';

export interface PalindromeInterval {
  /** 0-based inclusive start index in the input array */
  start: number;
  /** 0-based exclusive end index in the input array */
  end: number;
  /** Length in elements (bytes or code points) */
  length: number;
  /** Transformed Manacher center index `i` in `1..2n+1` */
  transformedCenter: number;
  /** True when length is even (center lies between two elements) */
  isEven: boolean;
  /** Half-length = Math.floor(length / 2) */
  halfLength: number;
  /** Matching mode used to detect this palindrome */
  mode: MatchMode;
}

export interface ManacherMetrics {
  inputLength: number;
  mode: MatchMode;
  /** Distinct maximal palindromes with length >= minLength */
  maximalCount: number;
  /** Longest palindrome found (null for empty input) */
  longest: PalindromeInterval | null;
  /** Exact union coverage in [0, 1] of bytes covered by >= 1 palindrome of length >= minLength */
  unionCoverageRatio: number;
  /** Exact number of bytes covered by >= 1 palindrome of length >= minLength */
  coveredBytes: number;
  /**
   * Mean overlapping radius sum per element (kept explicitly labeled as overlapping mass,
   * never misrepresented as a [0, 1] percentage).
   */
  overlappingRadiusPerElement: number;
  /** Exact number of data-element comparisons performed by Manacher */
  comparisons: number;
  /** Exact number of data-element comparisons performed by naive expand-around-center baseline */
  bruteForceEstimateComparisons: number;
  /** Runtime in milliseconds */
  durationMs: number;
  /** Minimum length threshold used for coverage/maximalCount */
  minLength: number;
}

export interface ManacherTraceStep {
  step: number;
  /** Current transformed center index i being evaluated */
  i: number;
  /** Current active rightmost center C before/during step */
  c: number;
  /** Current active rightmost boundary R before/during step */
  r: number;
  /** Mirror index 2C - i when i < R, else null */
  mirror: number | null;
  /** Initialized radius from mirror property */
  initialRadius: number;
  /** Final radius P[i] after expansion */
  finalRadius: number;
  /** Data-element comparisons made during THIS step */
  stepComparisons: number;
  /** Cumulative data-element comparisons so far */
  totalComparisons: number;
  /** Whether this step updated (C, R) */
  updatedBounds: boolean;
  /** Snapshot of C after step */
  nextC: number;
  /** Snapshot of R after step */
  nextR: number;
  /** Snapshot of P array up to index i (copy) */
  radii: number[];
  /** Human-readable explanation of what happened */
  note: string;
  /** Whether the step expanded past the mirror bound */
  expandedPastMirror: boolean;
}

export interface ManacherTraceResult {
  tokens: string[];
  mode: MatchMode;
  steps: ManacherTraceStep[];
  finalRadii: number[];
  intervals: PalindromeInterval[];
  totalComparisons: number;
  bruteForceComparisons: number;
  truncated: boolean;
  originalLength: number;
}

export interface E10Token {
  kind: E10TokenKind;
  /** Start offset in input of this pass */
  inputStart: number;
  /** Decoded output length contributed by this token */
  outputLength: number;
  /** Encoded wire size of this token (tag + varint + payload) */
  encodedSize: number;
  /** Payload bytes carried by this token */
  payload: Uint8Array;
}

export interface E10PassStats {
  passIndex: number;
  inputBytes: number;
  outputBytes: number;
  palindromesFolded: number;
  rcPalindromesFolded: number;
  literalTokens: number;
  foldedBytesSaved: number;
  tokensPreview: E10Token[];
  totalTokenCount: number;
}

export interface E10EncodeOptions {
  /** Allow Watson-Crick DNA reverse-complement folding tokens (RC_EVEN / RC_ODD) */
  allowDnaRc?: boolean;
  /** Maximum recursive folding passes (1 = single-pass, up to 8 = multi-pass) */
  maxPasses?: number;
  /** Capture a preview of tokens for inspection (default 0 for max speed) */
  previewTokenLimit?: number;
}

export interface E10EncodeResult {
  bytes: Uint8Array;
  originalSize: number;
  /** Payload bytes excluding 10B header and 32B SHA-256 trailer */
  payloadBytes: number;
  /** Fixed container framing bytes (10B header + 32B SHA-256 trailer = 42B) */
  framingBytes: number;
  passesUsed: number;
  flags: number;
  sha256Hex: string;
  passStats: E10PassStats[];
  encodeMs: number;
  /** Net bytes covered by palindromic tokens on pass 1 */
  pass1PalindromicBytes: number;
  pass1LiteralBytes: number;
  pass1TokenOverheadBytes: number;
}

export interface E10DecodeResult {
  bytes: Uint8Array;
  originalSize: number;
  passesUsed: number;
  flags: number;
  sha256Hex: string;
  sha256Verified: boolean;
  decodeMs: number;
}

export interface CodecBenchmarkRow {
  codecId: 'e10' | 'e10-rc' | 'rle' | 'lzss' | 'gzip';
  label: string;
  available: boolean;
  unavailableReason?: string;
  originalBytes: number;
  /** Full wire bytes emitted by this codec (including its own framing) */
  compressedBytes: number;
  /** Codec payload bytes excluding E10's 32B SHA-256 trailer (if applicable) */
  payloadOnlyBytes: number;
  /** Exact framing note for apples-to-apples transparency */
  framingNote: string;
  /** Compression ratio = originalBytes / compressedBytes (null when originalBytes === 0) */
  ratio: number | null;
  /** Bits per original byte = (compressedBytes * 8) / originalBytes (null when empty) */
  bitsPerByte: number | null;
  /** Percentage saved: (1 - compressed/original) * 100 (negative = expansion!) */
  spaceSavingsPct: number | null;
  encodeMs: number;
  decodeMs: number;
  /** Throughput in MiB/s (null when duration === 0 or unavailable) */
  encodeMiBS: number | null;
  /** True only if decoded bytes match original bytes AND SHA-256 digest */
  roundTripVerified: boolean;
  origSha256: string;
  decodedSha256: string;
  /** Extra diagnostic details */
  detail: string;
}

export interface EntropyStats {
  byteCount: number;
  uniqueBytes: number;
  /** Order-0 Shannon entropy H0 in bits per byte [0, 8] */
  shannonH0: number;
  /** Order-1 plug-in conditional entropy H(X_t | X_{t-1}) in bits per byte [0, 8] */
  markovH1: number;
  /** True when byteCount < 65,536 (finite-sample downward bias expected for plug-in H1) */
  h1SampleSparse: boolean;
  /** Theoretical minimum bytes under i.i.d. H0 coding: (byteCount * H0) / 8 */
  theoreticalMinBytesH0: number;
  /** Theoretical ceiling ratio under H0 (null if H0 === 0 or empty) */
  theoreticalMaxRatioH0: number | null;
}

export interface CorpusSample {
  id: string;
  name: string;
  category: 'DNA' | 'Mirrored' | 'Prose' | 'Telemetry' | 'Random' | 'User';
  description: string;
  expectedWinnerNote: string;
  bytes: Uint8Array;
  isText: boolean;
  dnaRecommended?: boolean;
}

export interface CorpusBenchmarkResult {
  corpusId: string;
  name: string;
  category: CorpusSample['category'];
  description: string;
  expectedWinnerNote: string;
  sizeBytes: number;
  timestamp: string;
  sha256Hex: string;
  entropy: EntropyStats;
  manacherExact: ManacherMetrics;
  manacherDnaRc: ManacherMetrics;
  codecs: CodecBenchmarkRow[];
  bestCodecId: CodecBenchmarkRow['codecId'] | null;
  e10Breakdown: {
    foldedHalfBytes: number;
    literalBytes: number;
    tokenHeaderBytes: number;
    framingBytes: number;
    savedByFoldingBytes: number;
    passesUsed: number;
  };
}
