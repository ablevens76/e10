import React, { useMemo, useState } from 'react';
import { BookOpen, Cpu, Dna, FlaskConical, Play, ShieldCheck, Waves } from 'lucide-react';
import { createPrng } from '../core/corpora.ts';
import { bruteForceManacherBytes, runManacherBytes } from '../core/manacher.ts';

interface ScalingPoint {
  n: number;
  manacherCmp: number;
  bruteCmp: number;
  manacherMs: number;
  bruteMs: number;
}

const SIZES = [128, 256, 512, 1024, 2048];

function runScalingExperiment(kind: 'worst-case' | 'random-dna'): ScalingPoint[] {
  const rng = createPrng(0x2026e10);
  const bases = [0x41, 0x43, 0x47, 0x54];
  return SIZES.map((n) => {
    const data = new Uint8Array(n);
    if (kind === 'worst-case') {
      data.fill(0x61); // 'a' * n triggers quadratic O(n^2) center expansion!
    } else {
      for (let i = 0; i < n; i++) data[i] = bases[Math.floor(rng() * 4)];
    }

    const t0 = performance.now();
    const fast = runManacherBytes(data, 'exact');
    const manacherMs = Math.max(0, performance.now() - t0);

    const t1 = performance.now();
    const brute = bruteForceManacherBytes(data, 'exact');
    const bruteMs = Math.max(0, performance.now() - t1);

    return {
      n,
      manacherCmp: fast.comparisons,
      bruteCmp: brute.comparisons,
      manacherMs,
      bruteMs,
    };
  });
}

export const ComplexityLab: React.FC = () => {
  const [kind, setKind] = useState<'worst-case' | 'random-dna'>('worst-case');
  const [seedTick, setSeedTick] = useState(0);

  const points = useMemo(() => {
    // seedTick lets user re-run live timing cleanly
    void seedTick;
    return runScalingExperiment(kind);
  }, [kind, seedTick]);

  // SVG chart dimensions
  const W = 680;
  const H = 240;
  const padL = 68;
  const padR = 24;
  const padT = 20;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxN = SIZES[SIZES.length - 1];
  const maxCmp = Math.max(1, ...points.map((p) => Math.max(p.manacherCmp, p.bruteCmp)));

  const xOf = (n: number) => padL + (n / maxN) * plotW;
  const yOf = (cmp: number) => padT + plotH * (1 - cmp / maxCmp);

  const manacherPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.n)} ${yOf(p.manacherCmp)}`).join(' ');
  const brutePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.n)} ${yOf(p.bruteCmp)}`).join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Live O(n) vs O(n^2) Scaling Proof */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Cpu size={16} className="text-emerald" />
              Empirical Complexity: O(n) Manacher vs. O(n²) Brute Force
            </h2>
            <p className="panel-sub">
              Measured live in your browser using exact data-byte comparison counters.
            </p>
          </div>
          <div className="toolbar">
            <button
              type="button"
              className={`btn btn-sm ${kind === 'worst-case' ? 'btn-active' : ''}`}
              aria-pressed={kind === 'worst-case'}
              onClick={() => setKind('worst-case')}
            >
              Worst-Case (a^n)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${kind === 'random-dna' ? 'btn-active' : ''}`}
              aria-pressed={kind === 'random-dna'}
              onClick={() => setKind('random-dna')}
            >
              Random ACGT
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => setSeedTick((t) => t + 1)}
            >
              <Play size={12} />
              Re-Measure
            </button>
          </div>
        </div>

        <div className="two-col">
          <div className="chart-box" style={{ overflowX: 'auto' }}>
            <svg
              width={W}
              height={H}
              viewBox={`0 0 ${W} ${H}`}
              style={{ width: '100%', height: 'auto', minWidth: 420 }}
              role="img"
              aria-label="Empirical comparison count chart of Manacher O(n) versus brute force O(n squared)"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + plotH * (1 - t);
                const label = Math.round(maxCmp * t).toLocaleString();
                return (
                  <g key={`gy-${t}`}>
                    <line
                      x1={padL}
                      x2={W - padR}
                      y1={y}
                      y2={y}
                      stroke="#1d2738"
                      strokeDasharray={t === 0 ? undefined : '3 4'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      fill="#7e8da6"
                      fontSize={10}
                      fontFamily="ui-monospace, Consolas, monospace"
                      textAnchor="end"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {points.map((p) => (
                <text
                  key={`gx-${p.n}`}
                  x={xOf(p.n)}
                  y={H - 16}
                  fill="#94a3b8"
                  fontSize={10}
                  fontFamily="ui-monospace, Consolas, monospace"
                  textAnchor="middle"
                >
                  n={p.n}
                </text>
              ))}

              <path d={brutePath} fill="none" stroke="#fb7185" strokeWidth={2.5} />
              <path d={manacherPath} fill="none" stroke="#10b981" strokeWidth={2.5} />

              {points.map((p) => (
                <g key={`pts-${p.n}`}>
                  <circle cx={xOf(p.n)} cy={yOf(p.bruteCmp)} r={4} fill="#fb7185">
                    <title>Brute force n={p.n}: {p.bruteCmp.toLocaleString()} cmp</title>
                  </circle>
                  <circle cx={xOf(p.n)} cy={yOf(p.manacherCmp)} r={4} fill="#10b981">
                    <title>Manacher n={p.n}: {p.manacherCmp.toLocaleString()} cmp</title>
                  </circle>
                </g>
              ))}

              <text x={W - padR} y={padT + 12} fill="#fb7185" fontSize={11} fontFamily="ui-monospace, Consolas, monospace" textAnchor="end">
                O(n²) Brute Force
              </text>
              <text x={W - padR} y={padT + 28} fill="#34d399" fontSize={11} fontFamily="ui-monospace, Consolas, monospace" textAnchor="end">
                O(n) Manacher
              </text>
            </svg>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">n (bytes)</th>
                  <th className="num">Manacher cmp</th>
                  <th className="num">Brute cmp</th>
                  <th className="num">Speedup</th>
                  <th className="num">ms (M / B)</th>
                </tr>
              </thead>
              <tbody>
                {points.map((p) => {
                  const factor = p.manacherCmp > 0 ? p.bruteCmp / p.manacherCmp : 1;
                  return (
                    <tr key={p.n}>
                      <td className="num">{p.n.toLocaleString()}</td>
                      <td className="num text-emerald">{p.manacherCmp.toLocaleString()}</td>
                      <td className="num text-rose">{p.bruteCmp.toLocaleString()}</td>
                      <td className="num">{factor.toFixed(1)}×</td>
                      <td className="num text-muted">
                        {p.manacherMs.toFixed(2)} / {p.bruteMs.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Shannon & Pigeonhole Reality Check */}
      <section className="panel">
        <h3 className="panel-title">
          <BookOpen size={16} className="text-amber" />
          Scientific Honesty: Why Palindromes Halve (Not Erase) Information
        </h3>
        <div className="two-col">
          <div className="callout callout-amber">
            <strong>What the legacy prototype got wrong:</strong>
            <p style={{ margin: '6px 0 0' }}>
              The original AI Studio prototype discarded the left-half bytes of every palindrome and
              charged only <code>4 bytes</code> per interval — violating Shannon&apos;s Source Coding
              Theorem. It also invented hardcoded Zstd/LZ4 estimates, reported a fabricated{' '}
              <code>algorithmicEnergy</code> constant in <code>pJ</code> (off by 10¹² from Joules),
              and promised a <code>25×</code> genomic compression target without any encoder or
              decoder.
            </p>
          </div>
          <div className="callout callout-emerald">
            <strong>The actual theorem (Pigeonhole Principle):</strong>
            <p style={{ margin: '6px 0 0' }}>
              Over an alphabet of size <code>|Σ| = 256</code>, there are <code>256^k</code> distinct
              even palindromes of length <code>L = 2k</code>. Identifying one uniquely requires at
              least <code>k log₂(256) = 8k</code> bits — literally the left half <code>w</code>.
            </p>
            <div className="formula-box" style={{ marginTop: 8 }}>
              E10(w · rev(w)) = [tag + uleb128(k)] + w &nbsp;⇒&nbsp; max single-fold ≈ 2.0×
            </div>
          </div>
        </div>
      </section>

      {/* Honest Trade-Offs Table */}
      <section className="panel">
        <h3 className="panel-title">Algorithm Complexity &amp; Honest Trade-Offs Matrix</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Algorithm</th>
                <th>Time / Space</th>
                <th>Symmetry Exploited</th>
                <th>Where It Wins</th>
                <th>Where It Loses</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong className="text-emerald">E10 Fold (Mirror)</strong></td>
                <td className="mono">O(n) / O(n)</td>
                <td>Exact byte reflection <code>w · rev(w)</code> (up to 8 recursive passes)</td>
                <td>High-entropy mirrored binary &amp; nested symmetric waveforms (beats Gzip ~2×!)</td>
                <td>English prose, random noise, ASCII DNA without 2-bit packing</td>
              </tr>
              <tr>
                <td><strong className="text-violet">E10-RC (DNA)</strong></td>
                <td className="mono">O(n) / O(n)</td>
                <td>Watson–Crick anti-reflexive involution (<code>A↔T, C↔G</code>) + spacer</td>
                <td>Inverted-repeat stem-loop hairpins vs. plain mirror folding &amp; RLE</td>
                <td>Without entropy/2-bit packing, ASCII ACGT still trails DEFLATE/Gzip</td>
              </tr>
              <tr>
                <td><strong className="text-amber">RLE (PackBits)</strong></td>
                <td className="mono">O(n) / O(1)</td>
                <td>Consecutive identical bytes (runs ≥ 3)</td>
                <td>Constant telemetry plateaus, flat scanlines, zero-filled blocks</td>
                <td>Natural language, DNA, random bytes, mirrored non-constant data</td>
              </tr>
              <tr>
                <td><strong className="text-rose">LZSS (32 KiB)</strong></td>
                <td className="mono">O(n) avg / O(W)</td>
                <td>Forward sliding-window substring copies (4–259 B)</td>
                <td>Prose, logs, source code, repeated packets</td>
                <td>High-entropy mirrored data (<code>w · rev(w)</code>) — cannot match reverse</td>
              </tr>
              <tr>
                <td><strong className="text-cyan">Gzip (DEFLATE)</strong></td>
                <td className="mono">O(n) / O(W)</td>
                <td>Forward LZ77 + canonical Huffman entropy coding</td>
                <td>General-purpose text, DNA ASCII packing, logs, structured files</td>
                <td>Single-axis mirrored high-entropy binary; incompressible random bytes</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Hidden High-Leverage Uses */}
      <section className="panel">
        <h3 className="panel-title">High-Leverage Practical Uses Beyond Compression</h3>
        <div className="uses-grid">
          <div className="use-card">
            <Dna size={18} className="text-violet" />
            <h4>1. Bioinformatics Inverted-Repeat Screening</h4>
            <p>
              Our involution-generalized O(n) Manacher scans FASTA DNA/RNA sequences directly for
              restriction motifs (EcoRI, BamHI, HindIII), CRISPR palindromic repeats, and hairpin
              stems with arbitrary loop spacers.
            </p>
          </div>
          <div className="use-card">
            <Waves size={18} className="text-cyan" />
            <h4>2. Signal Symmetry Diagnostics</h4>
            <p>
              Detects exact time-reversal mirrors and multi-fold reflection axes in quantized sensor
              waveforms, audio buffers, and synthetic test signals before choosing a transform coder.
            </p>
          </div>
          <div className="use-card">
            <ShieldCheck size={18} className="text-emerald" />
            <h4>3. Tamper-Evident Binary Container Lab</h4>
            <p>
              Combines ULEB128 varint framing, strict bounds checking against hostile headers, and
              FIPS 180-4 SHA-256 verification — an inspectable blueprint for safe lossless codecs.
            </p>
          </div>
          <div className="use-card">
            <FlaskConical size={18} className="text-amber" />
            <h4>4. Information-Theory Classroom Counterexample</h4>
            <p>
              The <code>W + rev(W)</code> corpus proves live that standard DEFLATE/Gzip is blind to
              reverse symmetry, while the uniform PRNG control proves Shannon&apos;s limit live.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
