/**
 * Real, pure-TypeScript lossless baseline codecs + native CompressionStream('gzip').
 * ZERO simulated/estimated ratios — every codec executes genuinely and round-trips.
 */

const MAX_DECODE_BYTES = 64 * 1024 * 1024; // 64 MiB safety cap

// ---------------------------------------------------------------------------
// 1. PackBits-style Byte Run-Length Encoding (RLE)
// ---------------------------------------------------------------------------
// Token byte t:
//   0x00..0x7F -> literal run of (t + 1) raw bytes (1..128)
//   0x80..0xFF -> repeat run of (t - 0x80 + 3) copies of next byte (3..130)

export function encodeRle(input: Uint8Array): Uint8Array {
  const n = input.length;
  if (n === 0) return new Uint8Array(0);

  const out: number[] = [];
  let i = 0;

  while (i < n) {
    // Measure identical byte run starting at i
    let runLen = 1;
    while (i + runLen < n && runLen < 130 && input[i + runLen] === input[i]) {
      runLen++;
    }

    if (runLen >= 3) {
      out.push(0x80 + (runLen - 3));
      out.push(input[i]);
      i += runLen;
    } else {
      // Accumulate literal run until a run of >= 3 repeats starts or 128 bytes reached
      const litStart = i;
      let litLen = 0;
      while (i < n && litLen < 128) {
        if (i + 2 < n && input[i] === input[i + 1] && input[i] === input[i + 2]) {
          break;
        }
        i++;
        litLen++;
      }
      out.push(litLen - 1);
      for (let k = 0; k < litLen; k++) {
        out.push(input[litStart + k]);
      }
    }
  }

  return Uint8Array.from(out);
}

export function decodeRle(encoded: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  const n = encoded.length;

  while (i < n) {
    const header = encoded[i++];
    if (header < 0x80) {
      const count = header + 1;
      if (i + count > n) {
        throw new Error('RLE decode error: truncated literal run');
      }
      if (out.length + count > MAX_DECODE_BYTES) {
        throw new Error('RLE decode error: decoded size exceeds safety cap');
      }
      for (let k = 0; k < count; k++) {
        out.push(encoded[i + k]);
      }
      i += count;
    } else {
      const count = header - 0x80 + 3;
      if (i >= n) {
        throw new Error('RLE decode error: truncated repeat byte');
      }
      if (out.length + count > MAX_DECODE_BYTES) {
        throw new Error('RLE decode error: decoded size exceeds safety cap');
      }
      const val = encoded[i++];
      for (let k = 0; k < count; k++) {
        out.push(val);
      }
    }
  }

  return Uint8Array.from(out);
}

// ---------------------------------------------------------------------------
// 2. Hash-Chain LZSS (LZ77 variant) — 32 KiB sliding window
// ---------------------------------------------------------------------------
// Header (8B): "LZSS" (4B) + originalLengthBE (4B)
// Blocks: 1 flag byte controlling up to 8 items (LSB first):
//   bit 0 -> 1 literal byte
//   bit 1 -> 3-byte back-reference: dist (uint16 BE, 1..32768), lenMinus4 (uint8, 0..255 => len 4..259)

const LZSS_MAGIC = new Uint8Array([0x4c, 0x5a, 0x53, 0x53]);
const LZSS_WINDOW = 32768;
const LZSS_MIN_MATCH = 4;
const LZSS_MAX_MATCH = 259; // 4 + 255
const LZSS_HASH_BITS = 16;
const LZSS_HASH_SIZE = 1 << LZSS_HASH_BITS;
const LZSS_MAX_CHAIN = 16;

function hash4(buf: Uint8Array, pos: number): number {
  const v =
    ((buf[pos] << 24) | (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3]) >>> 0;
  return (Math.imul(v, 2654435761) >>> (32 - LZSS_HASH_BITS)) & (LZSS_HASH_SIZE - 1);
}

export function encodeLzss(input: Uint8Array): Uint8Array {
  const n = input.length;
  const out: number[] = [0x4c, 0x5a, 0x53, 0x53, 0, 0, 0, 0];
  const hdrView = new DataView(new ArrayBuffer(4));
  hdrView.setUint32(0, n >>> 0, false);
  for (let i = 0; i < 4; i++) {
    out[4 + i] = hdrView.getUint8(i);
  }

  if (n === 0) return Uint8Array.from(out);

  const head = new Int32Array(LZSS_HASH_SIZE).fill(-1);
  const prev = new Int32Array(n).fill(-1);

  const insertHash = (pos: number): void => {
    if (pos + LZSS_MIN_MATCH > n) return;
    const h = hash4(input, pos);
    prev[pos] = head[h];
    head[h] = pos;
  };

  let pos = 0;
  let flagPos = -1;
  let flagByte = 0;
  let bitCount = 0;

  const ensureFlag = (): void => {
    if (bitCount === 0) {
      flagPos = out.length;
      out.push(0);
      flagByte = 0;
    }
  };

  const commitBit = (isMatch: boolean): void => {
    if (isMatch) {
      flagByte |= 1 << bitCount;
    }
    bitCount++;
    if (bitCount === 8) {
      out[flagPos] = flagByte;
      bitCount = 0;
    }
  };

  while (pos < n) {
    let bestLen = 0;
    let bestDist = 0;

    if (pos + LZSS_MIN_MATCH <= n) {
      const h = hash4(input, pos);
      let candidate = head[h];
      let steps = 0;
      const maxLenHere = Math.min(LZSS_MAX_MATCH, n - pos);

      while (candidate !== -1 && pos - candidate <= LZSS_WINDOW && steps < LZSS_MAX_CHAIN) {
        if (input[candidate] === input[pos]) {
          let len = 1;
          while (len < maxLenHere && input[candidate + len] === input[pos + len]) {
            len++;
          }
          if (len >= LZSS_MIN_MATCH && len > bestLen) {
            bestLen = len;
            bestDist = pos - candidate;
            if (bestLen === maxLenHere) break;
          }
        }
        candidate = prev[candidate];
        steps++;
      }
    }

    ensureFlag();
    if (bestLen >= LZSS_MIN_MATCH) {
      commitBit(true);
      out.push((bestDist >>> 8) & 0xff);
      out.push(bestDist & 0xff);
      out.push(bestLen - LZSS_MIN_MATCH);

      for (let k = 0; k < bestLen; k++) {
        insertHash(pos + k);
      }
      pos += bestLen;
    } else {
      commitBit(false);
      out.push(input[pos]);
      insertHash(pos);
      pos++;
    }
  }

  if (bitCount > 0) {
    out[flagPos] = flagByte;
  }

  return Uint8Array.from(out);
}

export function decodeLzss(encoded: Uint8Array): Uint8Array {
  if (encoded.length < 8) {
    throw new Error('LZSS decode error: truncated header');
  }
  for (let i = 0; i < 4; i++) {
    if (encoded[i] !== LZSS_MAGIC[i]) {
      throw new Error('LZSS decode error: invalid magic header');
    }
  }
  const view = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength);
  const origLen = view.getUint32(4, false);
  if (origLen > MAX_DECODE_BYTES) {
    throw new Error('LZSS decode error: declared size exceeds safety cap');
  }

  const out = new Uint8Array(origLen);
  let outPos = 0;
  let inPos = 8;

  while (outPos < origLen) {
    if (inPos >= encoded.length) {
      throw new Error('LZSS decode error: unexpected end of stream');
    }
    const flags = encoded[inPos++];
    for (let bit = 0; bit < 8 && outPos < origLen; bit++) {
      if ((flags & (1 << bit)) === 0) {
        if (inPos >= encoded.length) {
          throw new Error('LZSS decode error: truncated literal byte');
        }
        out[outPos++] = encoded[inPos++];
      } else {
        if (inPos + 3 > encoded.length) {
          throw new Error('LZSS decode error: truncated match token');
        }
        const dist = (encoded[inPos] << 8) | encoded[inPos + 1];
        const len = encoded[inPos + 2] + LZSS_MIN_MATCH;
        inPos += 3;

        if (dist === 0 || dist > outPos) {
          throw new Error(`LZSS decode error: invalid back-reference distance ${dist}`);
        }
        if (outPos + len > origLen) {
          throw new Error('LZSS decode error: match exceeds declared output length');
        }
        // Copy byte-by-byte to support overlapping self-referential matches cleanly
        for (let k = 0; k < len; k++) {
          out[outPos] = out[outPos - dist];
          outPos++;
        }
      }
    }
  }

  if (inPos !== encoded.length) {
    throw new Error('LZSS decode error: unexpected trailing bytes');
  }

  return out;
}

// ---------------------------------------------------------------------------
// 3. Native Gzip via Web Streams CompressionStream / DecompressionStream
//    Works identically in modern browsers AND Node.js v24+.
// ---------------------------------------------------------------------------

export function isGzipStreamSupported(): boolean {
  return (
    typeof globalThis.CompressionStream !== 'undefined' &&
    typeof globalThis.DecompressionStream !== 'undefined'
  );
}

async function pipeBytes(
  input: Uint8Array,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const readable = new Blob([copy.buffer]).stream().pipeThrough(transform);
  const reader = readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
      if (total > MAX_DECODE_BYTES) {
        throw new Error('Gzip stream error: output exceeds safety cap');
      }
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function encodeGzip(input: Uint8Array): Promise<Uint8Array> {
  if (!isGzipStreamSupported()) {
    throw new Error('CompressionStream("gzip") is not supported in this runtime');
  }
  return pipeBytes(input, new CompressionStream('gzip'));
}

export async function decodeGzip(compressed: Uint8Array): Promise<Uint8Array> {
  if (!isGzipStreamSupported()) {
    throw new Error('DecompressionStream("gzip") is not supported in this runtime');
  }
  return pipeBytes(compressed, new DecompressionStream('gzip'));
}
