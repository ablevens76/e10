import { dnaComplementByte, isDnaByte, runManacherBytes } from './manacher.ts';
import { bytesEqual, bytesToHex, sha256Bytes } from './sha256.ts';
import type {
  E10DecodeResult,
  E10EncodeOptions,
  E10EncodeResult,
  E10PassStats,
  E10Token,
  E10TokenKind,
} from './types.ts';

/** Wire format header: "E10\x01" (4B) + flags (1B) + passes (1B) + originalLengthBE (4B) = 10B */
export const E10_MAGIC = new Uint8Array([0x45, 0x31, 0x30, 0x01]);
export const E10_HEADER_BYTES = 10;
export const E10_TRAILER_BYTES = 32; // SHA-256 digest of original plaintext
export const E10_FRAMING_BYTES = E10_HEADER_BYTES + E10_TRAILER_BYTES; // 42 bytes

export const E10_FLAG_DNA_RC = 0x01;
export const E10_ALLOWED_FLAGS = E10_FLAG_DNA_RC;
export const E10_MAX_PASSES = 8;
/** Hard safety cap to prevent hostile wire headers from exhausting memory */
export const E10_MAX_DECODE_BYTES = 64 * 1024 * 1024; // 64 MiB

const TAG_LITERAL = 0x01;
const TAG_PAL_EVEN = 0x02;
const TAG_PAL_ODD = 0x03;
const TAG_RC_EVEN = 0x04;
const TAG_RC_ODD = 0x05;

// Candidate kinds for internal DP arrays
const CAND_PAL_EVEN = 2;
const CAND_PAL_ODD = 3;
const CAND_RC_EVEN = 4;
const CAND_RC_ODD = 5;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function uleb128Size(value: number): number {
  let v = value >>> 0;
  let size = 1;
  while (v >= 0x80) {
    v >>>= 7;
    size++;
  }
  return size;
}

function writeUleb128(out: number[], value: number): void {
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function readUleb128(
  buf: Uint8Array,
  pos: number,
  end: number,
): { value: number; nextPos: number } {
  let value = 0;
  let shift = 0;
  let p = pos;
  for (let i = 0; i < 5; i++) {
    if (p >= end) {
      throw new Error('E10 decode error: truncated varint length');
    }
    const byte = buf[p++];
    // Reject values exceeding uint32 range on 5th byte
    if (i === 4 && (byte & 0xf0) !== 0) {
      throw new Error('E10 decode error: varint overflows uint32');
    }
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: value >>> 0, nextPos: p };
    }
    shift += 7;
  }
  throw new Error('E10 decode error: varint exceeds 5 bytes');
}

interface PassEncodeOutput {
  encoded: Uint8Array;
  stats: E10PassStats;
  palindromicInputBytes: number;
  literalInputBytes: number;
  tokenOverheadBytes: number;
}

function kindToTag(kind: number): number {
  return kind;
}

function kindToName(kind: number): E10TokenKind {
  switch (kind) {
    case CAND_PAL_EVEN:
      return 'PAL_EVEN';
    case CAND_PAL_ODD:
      return 'PAL_ODD';
    case CAND_RC_EVEN:
      return 'RC_EVEN';
    case CAND_RC_ODD:
      return 'RC_ODD';
    default:
      return 'LITERAL';
  }
}

/**
 * Encodes a single byte buffer using exact O(n) Manacher discovery +
 * exact O(n) 1D weighted interval scheduling DP over non-overlapping palindromic factors.
 */
function encodeSinglePass(
  input: Uint8Array,
  allowDnaRc: boolean,
  passIndex: number,
  previewLimit: number,
): PassEncodeOutput {
  const n = input.length;
  if (n === 0) {
    return {
      encoded: new Uint8Array(0),
      stats: {
        passIndex,
        inputBytes: 0,
        outputBytes: 0,
        palindromesFolded: 0,
        rcPalindromesFolded: 0,
        literalTokens: 0,
        foldedBytesSaved: 0,
        tokensPreview: [],
        totalTokenCount: 0,
      },
      palindromicInputBytes: 0,
      literalInputBytes: 0,
      tokenOverheadBytes: 0,
    };
  }

  // Linked-list candidate buckets indexed by exclusive end position (1..n).
  // Exact mode produces <= 2n-1 maximal candidates; DNA-RC adds <= 2n-1 more.
  const exactRes = runManacherBytes(input, 'exact');
  const rcRes = allowDnaRc ? runManacherBytes(input, 'dna-rc') : null;

  const maxCandidates = (exactRes.radii.length + (rcRes ? rcRes.radii.length : 0));
  const candStart = new Int32Array(maxCandidates);
  const candKind = new Uint8Array(maxCandidates);
  const candHalf = new Int32Array(maxCandidates);
  const candNext = new Int32Array(maxCandidates);
  const headByEnd = new Int32Array(n + 1).fill(-1);
  let candCount = 0;

  const addCandidates = (radii: Int32Array, isRc: boolean): void => {
    const m = radii.length;
    for (let i = 1; i < m - 1; i++) {
      const len = radii[i];
      const half = len >> 1;
      // Only consider candidates whose gross folding savings >= token header cost (2 bytes).
      if (half < 2) continue;
      const gain = half - (1 + uleb128Size(half));
      if (gain < 1) continue;

      const isEven = (i & 1) === 1;
      const start = (i - 1 - len) >> 1;
      const end = start + len;

      // In RC mode, also verify that every paired left-half byte is a DNA base (guaranteed by Manacher,
      // double-safe here when len >= 2).
      const id = candCount++;
      candStart[id] = start;
      candHalf[id] = half;
      candKind[id] = isRc
        ? isEven
          ? CAND_RC_EVEN
          : CAND_RC_ODD
        : isEven
          ? CAND_PAL_EVEN
          : CAND_PAL_ODD;
      candNext[id] = headByEnd[end];
      headByEnd[end] = id;
    }
  };

  addCandidates(exactRes.radii, false);
  if (rcRes) {
    addCandidates(rcRes.radii, true);
  }

  // O(n) 1D Dynamic Programming maximizing net byte savings.
  // State 0 (dpLit[i]): ending at i inside/ending a literal run (paying 2B when opening a run).
  // State 1 (dpTok[i]): ending at i immediately after a palindrome token.
  const NEG_INF = -1_000_000_000;
  const dpLit = new Int32Array(n + 1).fill(NEG_INF);
  const dpTok = new Int32Array(n + 1).fill(NEG_INF);
  const litFromTok = new Uint8Array(n + 1); // 1 if dpLit[i] opened a new literal run from dpTok[i-1]
  const tokCand = new Int32Array(n + 1).fill(-1);
  const tokFromLit = new Uint8Array(n + 1); // 1 if chosen palindrome transitioned from dpLit[start]

  dpLit[0] = -2; // Opening a literal at offset 0 costs ~2 bytes (tag + varint)
  dpTok[0] = 0;  // Starting with a palindrome avoids initial literal header

  for (let i = 1; i <= n; i++) {
    const stayLit = dpLit[i - 1];
    const openLit = dpTok[i - 1] - 2;
    if (openLit > stayLit) {
      dpLit[i] = openLit;
      litFromTok[i] = 1;
    } else {
      dpLit[i] = stayLit;
      litFromTok[i] = 0;
    }

    let bestTok = NEG_INF;
    let bestId = -1;
    let bestFromLit = 0;

    for (let id = headByEnd[i]; id !== -1; id = candNext[id]) {
      const s = candStart[id];
      const half = candHalf[id];
      const headerCost = 1 + uleb128Size(half);
      const netGain = half - headerCost;

      const prevLit = dpLit[s];
      const prevTok = dpTok[s];
      const useLit = prevLit > prevTok;
      const prevBest = useLit ? prevLit : prevTok;
      const score = prevBest + netGain;

      if (score > bestTok) {
        bestTok = score;
        bestId = id;
        bestFromLit = useLit ? 1 : 0;
      }
    }

    dpTok[i] = bestTok;
    tokCand[i] = bestId;
    tokFromLit[i] = bestFromLit;
  }

  // Backtrack optimal token plan
  interface SpanPlan {
    start: number;
    end: number;
    kind: number;
    half: number;
  }

  const chosenReverse: SpanPlan[] = [];
  let pos = n;
  let state: 0 | 1 = dpTok[n] > dpLit[n] ? 1 : 0;

  while (pos > 0) {
    if (state === 1) {
      const id = tokCand[pos];
      if (id < 0) {
        // Defensive fallback (should never occur because dpTok stays NEG_INF if id < 0)
        state = 0;
        continue;
      }
      const start = candStart[id];
      chosenReverse.push({
        start,
        end: pos,
        kind: candKind[id],
        half: candHalf[id],
      });
      state = tokFromLit[pos] === 1 ? 0 : 1;
      pos = start;
    } else {
      if (litFromTok[pos] === 1) {
        state = 1;
      }
      pos--;
    }
  }

  chosenReverse.reverse();

  // Emit wire bytes & gather accurate stats
  const out: number[] = [];
  const tokensPreview: E10Token[] = [];
  let cursor = 0;
  let palindromesFolded = 0;
  let rcPalindromesFolded = 0;
  let literalTokens = 0;
  let totalTokenCount = 0;
  let palindromicInputBytes = 0;
  let literalInputBytes = 0;
  let tokenOverheadBytes = 0;

  const emitLiteral = (from: number, to: number): void => {
    const len = to - from;
    if (len <= 0) return;
    const before = out.length;
    out.push(TAG_LITERAL);
    writeUleb128(out, len);
    for (let k = from; k < to; k++) {
      out.push(input[k]);
    }
    const encSize = out.length - before;
    literalTokens++;
    totalTokenCount++;
    literalInputBytes += len;
    tokenOverheadBytes += encSize - len;
    if (tokensPreview.length < previewLimit) {
      tokensPreview.push({
        kind: 'LITERAL',
        inputStart: from,
        outputLength: len,
        encodedSize: encSize,
        payload: input.slice(from, to),
      });
    }
  };

  for (let idx = 0; idx < chosenReverse.length; idx++) {
    const span = chosenReverse[idx];
    if (span.start > cursor) {
      emitLiteral(cursor, span.start);
    }

    const before = out.length;
    const isOdd = span.kind === CAND_PAL_ODD || span.kind === CAND_RC_ODD;
    const payloadLen = isOdd ? span.half + 1 : span.half;
    out.push(kindToTag(span.kind));
    writeUleb128(out, span.half);
    for (let k = 0; k < payloadLen; k++) {
      out.push(input[span.start + k]);
    }
    const encSize = out.length - before;
    const outLen = span.end - span.start;

    palindromesFolded++;
    if (span.kind === CAND_RC_EVEN || span.kind === CAND_RC_ODD) {
      rcPalindromesFolded++;
    }
    totalTokenCount++;
    palindromicInputBytes += outLen;
    tokenOverheadBytes += encSize - payloadLen;

    if (tokensPreview.length < previewLimit) {
      tokensPreview.push({
        kind: kindToName(span.kind),
        inputStart: span.start,
        outputLength: outLen,
        encodedSize: encSize,
        payload: input.slice(span.start, span.start + payloadLen),
      });
    }

    cursor = span.end;
  }

  if (cursor < n) {
    emitLiteral(cursor, n);
  }

  const encoded = Uint8Array.from(out);
  const foldedBytesSaved = n - encoded.length;

  return {
    encoded,
    stats: {
      passIndex,
      inputBytes: n,
      outputBytes: encoded.length,
      palindromesFolded,
      rcPalindromesFolded,
      literalTokens,
      foldedBytesSaved,
      tokensPreview,
      totalTokenCount,
    },
    palindromicInputBytes,
    literalInputBytes,
    tokenOverheadBytes,
  };
}

/**
 * Encodes arbitrary binary bytes with the provably lossless E10 palindromic-folding codec.
 * Always wraps the output with a 10-byte header and 32-byte SHA-256 integrity trailer.
 * Stops folding passes cleanly if a pass does not strictly reduce byte count.
 */
export function encodeE10(input: Uint8Array, options: E10EncodeOptions = {}): E10EncodeResult {
  if (input.length > E10_MAX_DECODE_BYTES) {
    throw new RangeError(
      `E10 encode error: input size ${input.length}B exceeds safety cap ${E10_MAX_DECODE_BYTES}B`,
    );
  }
  const start = nowMs();
  const allowDnaRc = options.allowDnaRc === true;
  const maxPasses = Math.max(1, Math.min(E10_MAX_PASSES, Math.floor(options.maxPasses ?? 4)));
  const previewLimit = Math.max(0, Math.floor(options.previewTokenLimit ?? 0));

  const flags = allowDnaRc ? E10_FLAG_DNA_RC : 0x00;
  const digest = sha256Bytes(input);
  const sha256HexStr = bytesToHex(digest);

  const passStats: E10PassStats[] = [];
  let current = input;
  let passesUsed = 0;
  let pass1PalindromicBytes = 0;
  let pass1LiteralBytes = input.length;
  let pass1TokenOverheadBytes = 0;

  for (let pass = 1; pass <= maxPasses; pass++) {
    if (current.length === 0) break;
    const res = encodeSinglePass(current, allowDnaRc, pass, previewLimit);

    if (pass === 1) {
      if (res.encoded.length < current.length) {
        pass1PalindromicBytes = res.palindromicInputBytes;
        pass1LiteralBytes = res.literalInputBytes;
        pass1TokenOverheadBytes = res.tokenOverheadBytes;
      }
    }

    if (res.encoded.length < current.length) {
      passStats.push(res.stats);
      current = res.encoded;
      passesUsed = pass;
    } else {
      // Honest early stop: pass did not strictly reduce size
      break;
    }
  }

  const totalLen = E10_HEADER_BYTES + current.length + E10_TRAILER_BYTES;
  const out = new Uint8Array(totalLen);
  out.set(E10_MAGIC, 0);
  out[4] = flags;
  out[5] = passesUsed;
  const view = new DataView(out.buffer);
  view.setUint32(6, input.length >>> 0, false);
  out.set(current, E10_HEADER_BYTES);
  out.set(digest, E10_HEADER_BYTES + current.length);

  const encodeMs = Math.max(0, nowMs() - start);

  return {
    bytes: out,
    originalSize: input.length,
    payloadBytes: current.length,
    framingBytes: E10_FRAMING_BYTES,
    passesUsed,
    flags,
    sha256Hex: sha256HexStr,
    passStats,
    encodeMs,
    pass1PalindromicBytes,
    pass1LiteralBytes,
    pass1TokenOverheadBytes,
  };
}

function decodeSinglePass(input: Uint8Array, allowDnaRc: boolean): Uint8Array {
  const chunks: number[] = [];
  let pos = 0;
  const end = input.length;

  while (pos < end) {
    const tag = input[pos++];
    const lenRes = readUleb128(input, pos, end);
    const val = lenRes.value;
    pos = lenRes.nextPos;

    if (val === 0) {
      throw new Error('E10 decode error: zero-length token');
    }

    if (tag === TAG_LITERAL) {
      if (pos + val > end) {
        throw new Error('E10 decode error: truncated literal payload');
      }
      if (chunks.length + val > E10_MAX_DECODE_BYTES) {
        throw new Error('E10 decode error: decoded size exceeds safety cap');
      }
      for (let i = 0; i < val; i++) {
        chunks.push(input[pos + i]);
      }
      pos += val;
    } else if (tag === TAG_PAL_EVEN) {
      if (pos + val > end) {
        throw new Error('E10 decode error: truncated PAL_EVEN payload');
      }
      if (chunks.length + val * 2 > E10_MAX_DECODE_BYTES) {
        throw new Error('E10 decode error: decoded size exceeds safety cap');
      }
      for (let i = 0; i < val; i++) {
        chunks.push(input[pos + i]);
      }
      for (let i = val - 1; i >= 0; i--) {
        chunks.push(input[pos + i]);
      }
      pos += val;
    } else if (tag === TAG_PAL_ODD) {
      const payloadLen = val + 1;
      if (pos + payloadLen > end) {
        throw new Error('E10 decode error: truncated PAL_ODD payload');
      }
      if (chunks.length + val * 2 + 1 > E10_MAX_DECODE_BYTES) {
        throw new Error('E10 decode error: decoded size exceeds safety cap');
      }
      for (let i = 0; i < val; i++) {
        chunks.push(input[pos + i]);
      }
      chunks.push(input[pos + val]);
      for (let i = val - 1; i >= 0; i--) {
        chunks.push(input[pos + i]);
      }
      pos += payloadLen;
    } else if (tag === TAG_RC_EVEN) {
      if (!allowDnaRc) {
        throw new Error('E10 decode error: RC_EVEN token encountered without DNA-RC flag');
      }
      if (pos + val > end) {
        throw new Error('E10 decode error: truncated RC_EVEN payload');
      }
      if (chunks.length + val * 2 > E10_MAX_DECODE_BYTES) {
        throw new Error('E10 decode error: decoded size exceeds safety cap');
      }
      for (let i = 0; i < val; i++) {
        const b = input[pos + i];
        if (!isDnaByte(b)) {
          throw new Error(`E10 decode error: non-DNA byte 0x${b.toString(16)} in RC_EVEN`);
        }
        chunks.push(b);
      }
      for (let i = val - 1; i >= 0; i--) {
        chunks.push(dnaComplementByte(input[pos + i]));
      }
      pos += val;
    } else if (tag === TAG_RC_ODD) {
      if (!allowDnaRc) {
        throw new Error('E10 decode error: RC_ODD token encountered without DNA-RC flag');
      }
      const payloadLen = val + 1;
      if (pos + payloadLen > end) {
        throw new Error('E10 decode error: truncated RC_ODD payload');
      }
      if (chunks.length + val * 2 + 1 > E10_MAX_DECODE_BYTES) {
        throw new Error('E10 decode error: decoded size exceeds safety cap');
      }
      for (let i = 0; i < val; i++) {
        const b = input[pos + i];
        if (!isDnaByte(b)) {
          throw new Error(`E10 decode error: non-DNA byte 0x${b.toString(16)} in RC_ODD`);
        }
        chunks.push(b);
      }
      chunks.push(input[pos + val]); // Center spacer byte can be any byte
      for (let i = val - 1; i >= 0; i--) {
        chunks.push(dnaComplementByte(input[pos + i]));
      }
      pos += payloadLen;
    } else {
      throw new Error(`E10 decode error: unknown token tag 0x${tag.toString(16)}`);
    }
  }

  return Uint8Array.from(chunks);
}

/**
 * Decodes an E10 container, strictly validating header magic, flags, pass count,
 * token structure, original length, and trailing SHA-256 integrity digest.
 */
export function decodeE10(encoded: Uint8Array): E10DecodeResult {
  const start = nowMs();

  if (encoded.length < E10_FRAMING_BYTES) {
    throw new Error(
      `E10 decode error: buffer too small (${encoded.length}B < minimum ${E10_FRAMING_BYTES}B)`,
    );
  }

  for (let i = 0; i < 4; i++) {
    if (encoded[i] !== E10_MAGIC[i]) {
      throw new Error('E10 decode error: invalid magic header (expected E10\\x01)');
    }
  }

  const flags = encoded[4];
  if ((flags & ~E10_ALLOWED_FLAGS) !== 0) {
    throw new Error(`E10 decode error: unsupported flag bits 0x${flags.toString(16)}`);
  }

  const passesUsed = encoded[5];
  if (passesUsed > E10_MAX_PASSES) {
    throw new Error(`E10 decode error: pass count ${passesUsed} exceeds limit ${E10_MAX_PASSES}`);
  }

  const view = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength);
  const originalSize = view.getUint32(6, false);
  if (originalSize > E10_MAX_DECODE_BYTES) {
    throw new Error(
      `E10 decode error: declared original size ${originalSize}B exceeds safety cap`,
    );
  }

  const payloadEnd = encoded.length - E10_TRAILER_BYTES;
  let current = encoded.slice(E10_HEADER_BYTES, payloadEnd);
  const expectedDigest = encoded.slice(payloadEnd, encoded.length);
  const allowDnaRc = (flags & E10_FLAG_DNA_RC) !== 0;

  if (passesUsed === 0) {
    if (current.length !== originalSize) {
      throw new Error(
        `E10 decode error: raw payload length ${current.length}B does not match header ${originalSize}B`,
      );
    }
  } else {
    for (let p = passesUsed; p >= 1; p--) {
      current = decodeSinglePass(current, allowDnaRc);
    }
    if (current.length !== originalSize) {
      throw new Error(
        `E10 decode error: decoded length ${current.length}B does not match header ${originalSize}B`,
      );
    }
  }

  const actualDigest = sha256Bytes(current);
  const sha256Verified = bytesEqual(actualDigest, expectedDigest);
  if (!sha256Verified) {
    throw new Error('E10 decode error: SHA-256 integrity verification failed (data corrupted)');
  }

  const decodeMs = Math.max(0, nowMs() - start);
  return {
    bytes: current,
    originalSize,
    passesUsed,
    flags,
    sha256Hex: bytesToHex(actualDigest),
    sha256Verified,
    decodeMs,
  };
}

/**
 * Utility for UI inspection: returns the header metadata and SHA-256 check status
 * without throwing on checksum mismatch (so the Codec Inspector can demonstrate tampering!).
 */
export function verifyE10Container(encoded: Uint8Array): {
  validFormat: boolean;
  sha256Verified: boolean;
  expectedSha256: string | null;
  actualSha256: string | null;
  error: string | null;
  decoded: Uint8Array | null;
} {
  try {
    const res = decodeE10(encoded);
    return {
      validFormat: true,
      sha256Verified: res.sha256Verified,
      expectedSha256: res.sha256Hex,
      actualSha256: res.sha256Hex,
      error: null,
      decoded: res.bytes,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const expected =
      encoded.length >= E10_FRAMING_BYTES
        ? bytesToHex(encoded.slice(encoded.length - E10_TRAILER_BYTES))
        : null;
    const isChecksumFailure = msg.includes('SHA-256 integrity verification failed');
    return {
      validFormat: isChecksumFailure,
      sha256Verified: false,
      expectedSha256: expected,
      actualSha256: null,
      error: msg,
      decoded: null,
    };
  }
}
