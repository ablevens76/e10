import {
  decodeGzip,
  decodeLzss,
  decodeRle,
  encodeGzip,
  encodeLzss,
  encodeRle,
  isGzipStreamSupported,
} from './competitors.ts';
import { E10_FRAMING_BYTES, decodeE10, encodeE10 } from './e10Codec.ts';
import { calculateEntropy } from './entropy.ts';
import { analyzePalindromeMetrics } from './manacher.ts';
import { bytesEqual, sha256Hex } from './sha256.ts';
import type {
  CodecBenchmarkRow,
  CorpusBenchmarkResult,
  CorpusSample,
} from './types.ts';

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function computeStats(
  originalBytes: number,
  compressedBytes: number,
  encodeMs: number,
): {
  ratio: number | null;
  bitsPerByte: number | null;
  spaceSavingsPct: number | null;
  encodeMiBS: number | null;
} {
  if (originalBytes === 0) {
    return { ratio: null, bitsPerByte: null, spaceSavingsPct: null, encodeMiBS: null };
  }
  const ratio = compressedBytes > 0 ? originalBytes / compressedBytes : null;
  const bitsPerByte = (compressedBytes * 8) / originalBytes;
  const spaceSavingsPct = (1 - compressedBytes / originalBytes) * 100;
  const encodeMiBS =
    encodeMs > 0.001 ? originalBytes / (1024 * 1024) / (encodeMs / 1000) : null;
  return { ratio, bitsPerByte, spaceSavingsPct, encodeMiBS };
}

export async function benchmarkCorpusSample(sample: CorpusSample): Promise<CorpusBenchmarkResult> {
  const input = sample.bytes;
  const n = input.length;
  const origSha256 = sha256Hex(input);
  const entropy = calculateEntropy(input);
  const manacherExact = analyzePalindromeMetrics(input, 'exact', 4);
  const manacherDnaRc = analyzePalindromeMetrics(input, 'dna-rc', 6);

  const codecs: CodecBenchmarkRow[] = [];

  // 1. E10 Standard (Exact Mirror Folding, up to 4 recursive passes)
  const e10Enc = encodeE10(input, { allowDnaRc: false, maxPasses: 8 });
  const e10Dec = decodeE10(e10Enc.bytes);
  const e10DecHash = sha256Hex(e10Dec.bytes);
  const e10Verified =
    e10Dec.sha256Verified && e10DecHash === origSha256 && bytesEqual(input, e10Dec.bytes);
  const e10Stats = computeStats(n, e10Enc.bytes.length, e10Enc.encodeMs);
  codecs.push({
    codecId: 'e10',
    label: 'E10 Fold',
    available: true,
    originalBytes: n,
    compressedBytes: e10Enc.bytes.length,
    payloadOnlyBytes: e10Enc.payloadBytes,
    framingNote: `10B hdr + 32B SHA-256 (${E10_FRAMING_BYTES}B)`,
    ...e10Stats,
    encodeMs: e10Enc.encodeMs,
    decodeMs: e10Dec.decodeMs,
    roundTripVerified: e10Verified,
    origSha256,
    decodedSha256: e10DecHash,
    detail:
      e10Enc.passesUsed === 0
        ? '0 folds (stored raw to avoid bloat)'
        : `${e10Enc.passesUsed} pass(es), ${e10Enc.passStats.reduce((s, p) => s + p.palindromesFolded, 0)} folds`,
  });

  // 2. E10-RC (Mirror + Watson-Crick DNA Reverse-Complement Folding)
  const e10RcEnc = encodeE10(input, { allowDnaRc: true, maxPasses: 8 });
  const e10RcDec = decodeE10(e10RcEnc.bytes);
  const e10RcDecHash = sha256Hex(e10RcDec.bytes);
  const e10RcVerified =
    e10RcDec.sha256Verified && e10RcDecHash === origSha256 && bytesEqual(input, e10RcDec.bytes);
  const e10RcStats = computeStats(n, e10RcEnc.bytes.length, e10RcEnc.encodeMs);
  const rcFoldCount = e10RcEnc.passStats.reduce((s, p) => s + p.rcPalindromesFolded, 0);
  const totalRcPassFolds = e10RcEnc.passStats.reduce((s, p) => s + p.palindromesFolded, 0);
  codecs.push({
    codecId: 'e10-rc',
    label: 'E10-RC (DNA)',
    available: true,
    originalBytes: n,
    compressedBytes: e10RcEnc.bytes.length,
    payloadOnlyBytes: e10RcEnc.payloadBytes,
    framingNote: `10B hdr + 32B SHA-256 (${E10_FRAMING_BYTES}B)`,
    ...e10RcStats,
    encodeMs: e10RcEnc.encodeMs,
    decodeMs: e10RcDec.decodeMs,
    roundTripVerified: e10RcVerified,
    origSha256,
    decodedSha256: e10RcDecHash,
    detail:
      e10RcEnc.passesUsed === 0
        ? '0 folds (stored raw to avoid bloat)'
        : `${e10RcEnc.passesUsed} pass(es), ${totalRcPassFolds} folds (${rcFoldCount} DNA-RC)`,
  });

  // 3. Real PackBits RLE
  const rleT0 = nowMs();
  const rleEnc = encodeRle(input);
  const rleEncMs = Math.max(0, nowMs() - rleT0);
  const rleT1 = nowMs();
  const rleDec = decodeRle(rleEnc);
  const rleDecMs = Math.max(0, nowMs() - rleT1);
  const rleDecHash = sha256Hex(rleDec);
  const rleVerified = rleDecHash === origSha256 && bytesEqual(input, rleDec);
  const rleStats = computeStats(n, rleEnc.length, rleEncMs);
  codecs.push({
    codecId: 'rle',
    label: 'RLE (PackBits)',
    available: true,
    originalBytes: n,
    compressedBytes: rleEnc.length,
    payloadOnlyBytes: rleEnc.length,
    framingNote: '0B framing (external SHA-256)',
    ...rleStats,
    encodeMs: rleEncMs,
    decodeMs: rleDecMs,
    roundTripVerified: rleVerified,
    origSha256,
    decodedSha256: rleDecHash,
    detail: 'Pure byte run-length coding',
  });

  // 4. Real Hash-Chain LZSS (32 KiB window)
  const lzT0 = nowMs();
  const lzEnc = encodeLzss(input);
  const lzEncMs = Math.max(0, nowMs() - lzT0);
  const lzT1 = nowMs();
  const lzDec = decodeLzss(lzEnc);
  const lzDecMs = Math.max(0, nowMs() - lzT1);
  const lzDecHash = sha256Hex(lzDec);
  const lzVerified = lzDecHash === origSha256 && bytesEqual(input, lzDec);
  const lzStats = computeStats(n, lzEnc.length, lzEncMs);
  codecs.push({
    codecId: 'lzss',
    label: 'LZSS (32 KiB)',
    available: true,
    originalBytes: n,
    compressedBytes: lzEnc.length,
    payloadOnlyBytes: Math.max(0, lzEnc.length - 8),
    framingNote: '8B hdr (external SHA-256)',
    ...lzStats,
    encodeMs: lzEncMs,
    decodeMs: lzDecMs,
    roundTripVerified: lzVerified,
    origSha256,
    decodedSha256: lzDecHash,
    detail: 'Hash-chain LZ77, 4–259B match',
  });

  // 5. Real Native Gzip (CompressionStream)
  if (isGzipStreamSupported()) {
    try {
      const gzT0 = nowMs();
      const gzEnc = await encodeGzip(input);
      const gzEncMs = Math.max(0, nowMs() - gzT0);
      const gzT1 = nowMs();
      const gzDec = await decodeGzip(gzEnc);
      const gzDecMs = Math.max(0, nowMs() - gzT1);
      const gzDecHash = sha256Hex(gzDec);
      const gzVerified = gzDecHash === origSha256 && bytesEqual(input, gzDec);
      const gzStats = computeStats(n, gzEnc.length, gzEncMs);
      codecs.push({
        codecId: 'gzip',
        label: 'Gzip (Native)',
        available: true,
        originalBytes: n,
        compressedBytes: gzEnc.length,
        payloadOnlyBytes: Math.max(0, gzEnc.length - 18),
        framingNote: '18B RFC 1952 hdr+CRC32',
        ...gzStats,
        encodeMs: gzEncMs,
        decodeMs: gzDecMs,
        roundTripVerified: gzVerified,
        origSha256,
        decodedSha256: gzDecHash,
        detail: 'Web Streams DEFLATE + Huffman',
      });
    } catch (err) {
      codecs.push({
        codecId: 'gzip',
        label: 'Gzip (Native)',
        available: false,
        unavailableReason: err instanceof Error ? err.message : String(err),
        originalBytes: n,
        compressedBytes: 0,
        payloadOnlyBytes: 0,
        framingNote: 'Unavailable',
        ratio: null,
        bitsPerByte: null,
        spaceSavingsPct: null,
        encodeMs: 0,
        decodeMs: 0,
        encodeMiBS: null,
        roundTripVerified: false,
        origSha256,
        decodedSha256: '',
        detail: 'Stream API error',
      });
    }
  } else {
    codecs.push({
      codecId: 'gzip',
      label: 'Gzip (Native)',
      available: false,
      unavailableReason: 'CompressionStream("gzip") unavailable in this runtime',
      originalBytes: n,
      compressedBytes: 0,
      payloadOnlyBytes: 0,
      framingNote: 'Unavailable',
      ratio: null,
      bitsPerByte: null,
      spaceSavingsPct: null,
      encodeMs: 0,
      decodeMs: 0,
      encodeMiBS: null,
      roundTripVerified: false,
      origSha256,
      decodedSha256: '',
      detail: 'Not supported',
    });
  }

  // Pick smallest verified wire size as honest winner
  const verifiedAvailable = codecs.filter((c) => c.available && c.roundTripVerified);
  let bestCodecId: CodecBenchmarkRow['codecId'] | null = null;
  if (verifiedAvailable.length > 0 && n > 0) {
    let best = verifiedAvailable[0];
    for (let i = 1; i < verifiedAvailable.length; i++) {
      if (verifiedAvailable[i].compressedBytes < best.compressedBytes) {
        best = verifiedAvailable[i];
      }
    }
    bestCodecId = best.codecId;
  }

  // Pick E10 breakdown matching recommended mode for DNA vs exact.
  // Report exact final payload vs saved bytes so multi-pass bars always sum to original size cleanly.
  const activeE10 = sample.dnaRecommended ? e10RcEnc : e10Enc;
  const savedByFoldingBytes = Math.max(0, n - activeE10.payloadBytes);
  let literalBytes = 0;
  let tokenHeaderBytes = 0;
  let foldedHalfBytes = 0;
  if (activeE10.passesUsed === 0) {
    literalBytes = n;
  } else if (activeE10.passesUsed === 1) {
    literalBytes = activeE10.pass1LiteralBytes;
    tokenHeaderBytes = activeE10.pass1TokenOverheadBytes;
    foldedHalfBytes = Math.max(0, activeE10.payloadBytes - literalBytes - tokenHeaderBytes);
  } else {
    // Multi-pass recursively folds earlier pass streams including their headers/literals.
    // Split stored payload cleanly into final seed/payload vs last-pass overhead.
    const lastPass = activeE10.passStats[activeE10.passStats.length - 1];
    tokenHeaderBytes = Math.min(
      activeE10.payloadBytes,
      lastPass ? Math.max(0, lastPass.totalTokenCount * 2) : 0,
    );
    foldedHalfBytes = Math.max(0, activeE10.payloadBytes - tokenHeaderBytes);
  }

  return {
    corpusId: sample.id,
    name: sample.name,
    category: sample.category,
    description: sample.description,
    expectedWinnerNote: sample.expectedWinnerNote,
    sizeBytes: n,
    timestamp: new Date().toISOString(),
    sha256Hex: origSha256,
    entropy,
    manacherExact,
    manacherDnaRc,
    codecs,
    bestCodecId,
    e10Breakdown: {
      foldedHalfBytes,
      literalBytes,
      tokenHeaderBytes,
      framingBytes: activeE10.framingBytes,
      savedByFoldingBytes,
      passesUsed: activeE10.passesUsed,
    },
  };
}

export async function runBenchmarkSuite(
  samples: CorpusSample[],
): Promise<CorpusBenchmarkResult[]> {
  const results: CorpusBenchmarkResult[] = [];
  for (const sample of samples) {
    results.push(await benchmarkCorpusSample(sample));
  }
  return results;
}

function csvEscape(value: string | number | boolean | null): string {
  if (value === null) return '';
  let str = String(value);
  // Neutralize spreadsheet formula injection (CWE-1236) for non-numeric strings
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportBenchmarksToCsv(results: CorpusBenchmarkResult[]): string {
  const headers = [
    'corpus_id',
    'corpus_name',
    'category',
    'original_bytes',
    'shannon_h0_bits',
    'markov_h1_bits',
    'manacher_exact_coverage_pct',
    'manacher_dnarc_coverage_pct',
    'manacher_exact_comparisons',
    'brute_force_comparisons',
    'codec_id',
    'codec_label',
    'compressed_bytes',
    'payload_only_bytes',
    'ratio',
    'bits_per_byte',
    'savings_pct',
    'encode_ms',
    'decode_ms',
    'round_trip_verified',
    'framing_note',
    'orig_sha256',
  ];

  const rows: string[] = [headers.join(',')];
  for (const r of results) {
    for (const c of r.codecs) {
      rows.push(
        [
          r.corpusId,
          r.name,
          r.category,
          r.sizeBytes,
          r.entropy.shannonH0.toFixed(4),
          r.entropy.markovH1.toFixed(4),
          (r.manacherExact.unionCoverageRatio * 100).toFixed(2),
          (r.manacherDnaRc.unionCoverageRatio * 100).toFixed(2),
          r.manacherExact.comparisons,
          r.manacherExact.bruteForceEstimateComparisons,
          c.codecId,
          c.label,
          c.compressedBytes,
          c.payloadOnlyBytes,
          c.ratio === null ? '' : c.ratio.toFixed(4),
          c.bitsPerByte === null ? '' : c.bitsPerByte.toFixed(4),
          c.spaceSavingsPct === null ? '' : c.spaceSavingsPct.toFixed(2),
          c.encodeMs.toFixed(3),
          c.decodeMs.toFixed(3),
          c.roundTripVerified,
          c.framingNote,
          r.sha256Hex,
        ]
          .map(csvEscape)
          .join(','),
      );
    }
  }
  return rows.join('\n') + '\n';
}

export function exportBenchmarksToJson(results: CorpusBenchmarkResult[]): string {
  return JSON.stringify(
    {
      schema: 'e10-palindromic-lab/benchmark-report@v2',
      generatedAt: new Date().toISOString(),
      methodology:
        'All compression sizes, timings, and SHA-256 round-trip verifications are measured live with zero estimated or simulated values. Framing overhead differences are reported explicitly per codec.',
      results,
    },
    null,
    2,
  );
}
