import { dnaComplementByte } from './manacher.ts';
import { utf8ToBytes } from './entropy.ts';
import type { CorpusSample } from './types.ts';

/**
 * Deterministic mulberry32 PRNG for reproducible scientific benchmarks.
 * Zero Math.random() drift between runs or machines.
 */
export function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function revBytes(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) {
    out[i] = src[src.length - 1 - i];
  }
  return out;
}

function revCompDna(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const c = dnaComplementByte(src[src.length - 1 - i]);
    out[i] = c >= 0 ? c : src[src.length - 1 - i];
  }
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/**
 * Curated scientific benchmark suite demonstrating honestly where
 * palindromic folding wins vs. where LZSS/Gzip/RLE and Shannon limits dominate.
 */
export function getCuratedCorpora(): CorpusSample[] {
  // 1. High-entropy single-axis mirrored binary: W + rev(W)
  // LZ77/Gzip cannot match reversed bytes, while E10 folds it cleanly in half!
  const rngMirror = createPrng(0xe102026);
  const halfRand = new Uint8Array(2048);
  for (let i = 0; i < halfRand.length; i++) {
    halfRand[i] = Math.floor(rngMirror() * 256);
  }
  const mirroredBinary = concatBytes([halfRand, revBytes(halfRand)]);

  // 2. Recursive nested mirrored waveform (4-fold symmetry)
  // Demonstrates bounded multi-pass recursive palindrome folding.
  const rngWave = createPrng(0x2037a10);
  let wave = new Uint8Array(256);
  for (let i = 0; i < wave.length; i++) {
    wave[i] = Math.floor(rngWave() * 256);
  }
  for (let depth = 0; depth < 4; depth++) {
    wave = concatBytes([wave, revBytes(wave)]);
  }

  // 3. Synthetic DNA Restriction Motifs & Inverted-Repeat Stem-Loop Hairpins
  // Incorporates real restriction sites (EcoRI GAATTC, BamHI GGATCC, HindIII AAGCTT,
  // PstI CTGCAG, SalI GTCGAC, NotI GCGGCCGC) plus synthetic CRISPR/tRNA-style hairpins.
  const dnaRng = createPrng(0xac67f00d);
  const bases = [0x41, 0x43, 0x47, 0x54]; // A, C, G, T
  const enzymes = [
    'GAATTC', // EcoRI
    'GGATCC', // BamHI
    'AAGCTT', // HindIII
    'CTGCAG', // PstI
    'GTCGAC', // SalI
    'GCGGCCGC', // NotI
  ];
  const dnaParts: Uint8Array[] = [];
  for (let block = 0; block < 28; block++) {
    // Short restriction motif flanked by random DNA context
    const flank = new Uint8Array(12);
    for (let i = 0; i < flank.length; i++) flank[i] = bases[Math.floor(dnaRng() * 4)];
    dnaParts.push(flank);
    dnaParts.push(utf8ToBytes(enzymes[block % enzymes.length]));

    // Longer inverted-repeat hairpin: stem + 3bp loop + revComp(stem)
    const stemLen = 40 + Math.floor(dnaRng() * 35);
    const stem = new Uint8Array(stemLen);
    for (let i = 0; i < stemLen; i++) stem[i] = bases[Math.floor(dnaRng() * 4)];
    const loop = new Uint8Array(3);
    for (let i = 0; i < 3; i++) loop[i] = bases[Math.floor(dnaRng() * 4)];
    dnaParts.push(stem, loop, revCompDna(stem));
  }
  const dnaBytes = concatBytes(dnaParts);

  // 4. English Technical Prose (original passage written for this lab)
  const proseParagraph = [
    'Shannon entropy measures the average self-information emitted by a memoryless source.',
    'A lossless encoder cannot compress arbitrary uniform bytes below eight bits per byte,',
    'because the pigeonhole principle guarantees fewer short bitstrings than long inputs.',
    'Palindromic folding exploits reflection symmetry: storing the left half of a palindrome',
    'lets a decoder reconstruct the reversed right half without transmitting duplicate data.',
    'However, general palindromes still carry half their original information content,',
    'so single-axis reflection halves length instead of collapsing it to constant overhead.',
    'By contrast, Lempel-Ziv dictionaries exploit arbitrary forward substring repetitions',
    'and therefore dominate English prose, source code, and structured diagnostic logs.\n',
  ].join(' ');
  const proseBytes = utf8ToBytes(proseParagraph.repeat(6));

  // 5. Run-Length Sensor Telemetry Plateaus
  const teleRng = createPrng(0x5e4502);
  const teleParts: Uint8Array[] = [];
  const levels = [0x00, 0x20, 0x7f, 0x80, 0xc0, 0xff];
  for (let s = 0; s < 48; s++) {
    const val = levels[Math.floor(teleRng() * levels.length)];
    const len = 60 + Math.floor(teleRng() * 68);
    const seg = new Uint8Array(len);
    seg.fill(val);
    teleParts.push(seg);
    // Occasional 2-byte transition jitter
    teleParts.push(new Uint8Array([Math.floor(teleRng() * 256), Math.floor(teleRng() * 256)]));
  }
  const telemetryBytes = concatBytes(teleParts);

  // 6. Uniform Random PRNG Bytes (Shannon incompressible control)
  const randRng = createPrng(0xdeadbeef);
  const randomBytes = new Uint8Array(4096);
  for (let i = 0; i < randomBytes.length; i++) {
    randomBytes[i] = Math.floor(randRng() * 256);
  }

  return [
    {
      id: 'mirrored-high-entropy',
      name: 'Mirrored High-Entropy Binary',
      category: 'Mirrored',
      description: '2,048 random bytes followed by their exact reverse (W + rev(W), 4,096 B).',
      expectedWinnerNote: 'E10 wins (~1.97x): Gzip/LZSS cannot match reversed substrings.',
      bytes: mirroredBinary,
      isText: false,
    },
    {
      id: 'recursive-mirror-4x',
      name: 'Recursive 4-Fold Mirror Signal',
      category: 'Mirrored',
      description: '256-byte PRNG seed mirrored recursively 4 times (4,096 B symmetric signal).',
      expectedWinnerNote: 'Multi-pass E10 & Gzip both exploit nested symmetry (~10–14x).',
      bytes: wave,
      isText: false,
    },
    {
      id: 'dna-hairpins',
      name: 'DNA Restriction & Hairpins',
      category: 'DNA',
      description:
        'Synthetic FASTA-style sequence with EcoRI/BamHI/HindIII/PstI/SalI/NotI motifs and 40–74 bp stem-loop inverted repeats.',
      expectedWinnerNote: 'E10-RC folds Watson–Crick stems; Gzip also packs 4-letter ACGT tightly.',
      bytes: dnaBytes,
      isText: true,
      dnaRecommended: true,
    },
    {
      id: 'english-prose',
      name: 'English Technical Prose',
      category: 'Prose',
      description: 'Original information-theory prose repeated 6× for realistic dictionary context.',
      expectedWinnerNote: 'Gzip & LZSS dominate honestly; prose lacks long mirror palindromes.',
      bytes: proseBytes,
      isText: true,
    },
    {
      id: 'sensor-telemetry',
      name: 'Run-Length Telemetry',
      category: 'Telemetry',
      description: 'Plateau sensor bursts (60–127 identical bytes) with brief transition jitter.',
      expectedWinnerNote: 'RLE & Gzip crush E10 (RLE excels on constant-byte runs).',
      bytes: telemetryBytes,
      isText: false,
    },
    {
      id: 'random-control',
      name: 'Random PRNG Bytes (Control)',
      category: 'Random',
      description: '4,096 bytes of seeded uniform pseudorandom noise (~7.95 bits/byte H0).',
      expectedWinnerNote: 'Shannon limit: every lossless codec expands slightly (<1.00x).',
      bytes: randomBytes,
      isText: false,
    },
  ];
}
