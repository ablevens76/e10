import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Upload,
  CheckCircle2,
} from 'lucide-react';
import {
  benchmarkCorpusSample,
  exportBenchmarksToCsv,
  exportBenchmarksToJson,
  runBenchmarkSuite,
} from '../core/benchmark.ts';
import { getCuratedCorpora } from '../core/corpora.ts';
import type { CodecBenchmarkRow, CorpusBenchmarkResult, CorpusSample } from '../core/types.ts';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB safe interactive limit

const CODEC_COLORS: Record<CodecBenchmarkRow['codecId'], string> = {
  e10: '#10b981',
  'e10-rc': '#a78bfa',
  rle: '#f59e0b',
  lzss: '#fb7185',
  gzip: '#38bdf8',
};

function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Defer revoke slightly so browser completes the download handshake
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(2)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
}

export const BenchmarkDashboard: React.FC = () => {
  const [results, setResults] = useState<CorpusBenchmarkResult[]>([]);
  const [selectedId, setSelectedId] = useState<string>('mirrored-high-entropy');
  const [metricView, setMetricView] = useState<'ratio' | 'bpb'>('ratio');
  const [isRunning, setIsRunning] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const curated = useMemo(() => getCuratedCorpora(), []);

  const executeSuite = async () => {
    setIsRunning(true);
    setUploadError(null);
    try {
      const fresh = await runBenchmarkSuite(curated);
      setResults(fresh);
      setSelectedId((prev) => (fresh.some((r) => r.corpusId === prev) ? prev : fresh[0].corpusId));
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    let active = true;
    setIsRunning(true);
    runBenchmarkSuite(curated)
      .then((res) => {
        if (!active) return;
        setResults(res);
        setIsRunning(false);
      })
      .catch((err) => {
        if (!active) return;
        setUploadError(err instanceof Error ? err.message : String(err));
        setIsRunning(false);
      });
    return () => {
      active = false;
    };
  }, [curated]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;

    setUploadError(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError(
        `"${file.name}" is ${formatBytes(file.size)}, exceeding the 2.00 MiB interactive benchmark cap. Slice a sample or run smaller inputs.`,
      );
      return;
    }

    setIsRunning(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const lower = file.name.toLowerCase();
      const isDna =
        lower.endsWith('.fasta') ||
        lower.endsWith('.fa') ||
        lower.endsWith('.fna') ||
        lower.endsWith('.dna') ||
        lower.endsWith('.fastq');

      const sample: CorpusSample = {
        id: `user-${Date.now()}`,
        name: file.name,
        category: 'User',
        description: `User-supplied local file (${formatBytes(bytes.length)}, read as raw Uint8Array bytes — zero network upload).`,
        expectedWinnerNote: 'Measured live with zero assumptions; check SHA-256 round-trip badges below.',
        bytes,
        isText: false,
        dnaRecommended: isDna,
      };
      const bench = await benchmarkCorpusSample(sample);
      setResults((prev) => [bench, ...prev]);
      setSelectedId(bench.corpusId);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsRunning(false);
    }
  };

  const selected = results.find((r) => r.corpusId === selectedId) ?? results[0] ?? null;

  // Grouped SVG bar chart dimensions (for all corpora across primary codecs)
  const chartCodecs: CodecBenchmarkRow['codecId'][] = ['e10', 'e10-rc', 'rle', 'lzss', 'gzip'];
  const chartHeight = 250;
  const chartPadL = 48;
  const chartPadR = 16;
  const chartPadT = 20;
  const chartPadB = 46;
  const plotH = chartHeight - chartPadT - chartPadB;
  const groupW = 132;
  const chartW = Math.max(660, chartPadL + chartPadR + results.length * groupW);

  let maxVal = metricView === 'bpb' ? 10 : 2;
  if (metricView === 'ratio') {
    for (const r of results) {
      for (const c of r.codecs) {
        if (c.ratio !== null && c.ratio > maxVal) maxVal = c.ratio;
      }
    }
    maxVal = Math.ceil(maxVal * 1.12);
  } else {
    for (const r of results) {
      for (const c of r.codecs) {
        if (c.bitsPerByte !== null && c.bitsPerByte > maxVal) maxVal = c.bitsPerByte;
      }
    }
    maxVal = Math.ceil(maxVal * 1.1);
  }

  const verifiedTotal = results.reduce(
    (sum, r) => sum + r.codecs.filter((c) => c.available && c.roundTripVerified).length,
    0,
  );
  const availableTotal = results.reduce((sum, r) => sum + r.codecs.filter((c) => c.available).length, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Action Bar */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <BarChart3 size={16} className="text-emerald" />
              Honest Live Compression Benchmark Suite
            </h2>
            <p className="panel-sub">
              Zero fake estimates or hardcoded competitor ratios. Every codec encodes, decodes, and
              verifies SHA-256 parity in-browser.
            </p>
          </div>
          <div className="toolbar">
            <input
              ref={fileRef}
              type="file"
              style={{ display: 'none' }}
              aria-label="Upload local file for raw byte benchmarking"
              onChange={handleUpload}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fileRef.current?.click()}
              disabled={isRunning}
            >
              <Upload size={13} />
              Test Local File (≤2 MiB)
            </button>
            <button type="button" className="btn btn-sm" onClick={executeSuite} disabled={isRunning}>
              <RefreshCw size={13} />
              {isRunning ? 'Running…' : 'Re-Run Suite'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={results.length === 0}
              onClick={() =>
                downloadText(
                  `e10-benchmark-report-${Date.now()}.csv`,
                  exportBenchmarksToCsv(results),
                  'text/csv;charset=utf-8',
                )
              }
            >
              <Download size={13} />
              CSV
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={results.length === 0}
              onClick={() =>
                downloadText(
                  `e10-benchmark-report-${Date.now()}.json`,
                  exportBenchmarksToJson(results),
                  'application/json;charset=utf-8',
                )
              }
            >
              <Download size={13} />
              JSON
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="callout callout-rose" role="alert">
            <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {uploadError}
          </div>
        )}

        {/* Verification Summary Banner */}
        <div className="callout callout-emerald" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            <ShieldCheck size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} className="text-emerald" />
            <strong>Round-Trip Integrity:</strong> {verifiedTotal} / {availableTotal} codec runs
            verified byte-identical via SHA-256 across {results.length} corpora.
          </span>
          <span className="mono" style={{ fontSize: 11.5 }}>
            100% offline · Web Streams Gzip + pure-TS E10 / RLE / LZSS
          </span>
        </div>

        {/* Grouped Bar Chart */}
        <div className="panel-header" style={{ paddingTop: 4 }}>
          <div className="legend-row">
            {chartCodecs.map((id) => (
              <span key={id} className="legend-item">
                <span className="legend-swatch" style={{ background: CODEC_COLORS[id] }} />
                {id === 'e10'
                  ? 'E10 Fold'
                  : id === 'e10-rc'
                    ? 'E10-RC (DNA)'
                    : id === 'rle'
                      ? 'RLE (PackBits)'
                      : id === 'lzss'
                        ? 'LZSS (32 KiB)'
                        : 'Gzip (Native)'}
              </span>
            ))}
          </div>
          <div className="toolbar" role="group" aria-label="Chart metric view">
            <button
              type="button"
              className={`btn btn-sm ${metricView === 'ratio' ? 'btn-active' : ''}`}
              aria-pressed={metricView === 'ratio'}
              onClick={() => setMetricView('ratio')}
            >
              Ratio (x, higher better)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${metricView === 'bpb' ? 'btn-active' : ''}`}
              aria-pressed={metricView === 'bpb'}
              onClick={() => setMetricView('bpb')}
            >
              Bits/Byte (lower better)
            </button>
          </div>
        </div>

        <div className="chart-box" style={{ overflowX: 'auto' }}>
          {results.length === 0 ? (
            <div className="text-muted" style={{ padding: 28, textAlign: 'center' }}>
              Running live benchmarks…
            </div>
          ) : (
            <svg
              width={chartW}
              height={chartHeight}
              viewBox={`0 0 ${chartW} ${chartHeight}`}
              role="img"
              aria-label={`Grouped bar chart comparing compression ${metricView === 'ratio' ? 'ratio' : 'bits per byte'} across all corpora`}
            >
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = chartPadT + plotH * (1 - t);
                const val = maxVal * t;
                return (
                  <g key={`grid-${t}`}>
                    <line
                      x1={chartPadL}
                      x2={chartW - chartPadR}
                      y1={y}
                      y2={y}
                      stroke="#1d2738"
                      strokeDasharray={t === 0 ? undefined : '3 4'}
                    />
                    <text
                      x={chartPadL - 8}
                      y={y + 4}
                      fill="#7e8da6"
                      fontSize={10}
                      fontFamily="ui-monospace, Consolas, monospace"
                      textAnchor="end"
                    >
                      {metricView === 'ratio' ? `${val.toFixed(1)}x` : val.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {/* Reference line: 1.0x parity or 8.0 bpb raw */}
              {(() => {
                const refVal = metricView === 'ratio' ? 1 : 8;
                if (refVal > maxVal) return null;
                const y = chartPadT + plotH * (1 - refVal / maxVal);
                return (
                  <g>
                    <line
                      x1={chartPadL}
                      x2={chartW - chartPadR}
                      y1={y}
                      y2={y}
                      stroke="#fb7185"
                      strokeWidth={1.1}
                      strokeDasharray="5 4"
                      opacity={0.75}
                    />
                    <text
                      x={chartW - chartPadR - 4}
                      y={y - 4}
                      fill="#fb7185"
                      fontSize={9.5}
                      fontFamily="ui-monospace, Consolas, monospace"
                      textAnchor="end"
                    >
                      {metricView === 'ratio' ? '1.0x parity (no gain)' : '8.0 bpb (uncompressed)'}
                    </text>
                  </g>
                );
              })()}

              {/* Bars */}
              {results.map((r, gIdx) => {
                const gx = chartPadL + gIdx * groupW;
                const barW = 16;
                const barGap = 4;
                const innerW = chartCodecs.length * barW + (chartCodecs.length - 1) * barGap;
                const startX = gx + (groupW - innerW) / 2;
                const shortName =
                  r.name.length > 16 ? `${r.name.slice(0, 15)}…` : r.name;

                return (
                  <g
                    key={r.corpusId}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedId(r.corpusId)}
                  >
                    {r.corpusId === selected?.corpusId && (
                      <rect
                        x={gx + 4}
                        y={chartPadT - 4}
                        width={groupW - 8}
                        height={plotH + 38}
                        rx={6}
                        fill="rgba(16, 185, 129, 0.06)"
                        stroke="rgba(16, 185, 129, 0.28)"
                      />
                    )}
                    {chartCodecs.map((cid, cIdx) => {
                      const row = r.codecs.find((c) => c.codecId === cid);
                      const val =
                        row && row.available
                          ? metricView === 'ratio'
                            ? (row.ratio ?? 0)
                            : (row.bitsPerByte ?? 0)
                          : 0;
                      const h = Math.max(0, Math.min(plotH, (val / maxVal) * plotH));
                      const x = startX + cIdx * (barW + barGap);
                      const y = chartPadT + plotH - h;
                      return (
                        <rect
                          key={cid}
                          x={x}
                          y={y}
                          width={barW}
                          height={h}
                          rx={2}
                          fill={CODEC_COLORS[cid]}
                          opacity={r.corpusId === selected?.corpusId ? 1 : 0.72}
                        >
                          <title>
                            {r.name} · {row?.label ?? cid}:{' '}
                            {metricView === 'ratio'
                              ? `${val.toFixed(3)}x`
                              : `${val.toFixed(2)} bpb`}
                          </title>
                        </rect>
                      );
                    })}
                    <text
                      x={gx + groupW / 2}
                      y={chartHeight - 24}
                      fill={r.corpusId === selected?.corpusId ? '#edf2f9' : '#94a3b8'}
                      fontSize={10.5}
                      fontWeight={r.corpusId === selected?.corpusId ? 700 : 500}
                      textAnchor="middle"
                    >
                      {shortName}
                    </text>
                    <text
                      x={gx + groupW / 2}
                      y={chartHeight - 10}
                      fill="#64748b"
                      fontSize={9.5}
                      fontFamily="ui-monospace, Consolas, monospace"
                      textAnchor="middle"
                    >
                      {r.category} · {r.sizeBytes}B
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Corpus Selector Strip */}
        <div className="corpus-strip" role="group" aria-label="Select corpus detail">
          {results.map((r) => {
            const winner = r.codecs.find((c) => c.codecId === r.bestCodecId);
            return (
              <button
                key={r.corpusId}
                type="button"
                className="corpus-chip"
                aria-pressed={selected?.corpusId === r.corpusId}
                onClick={() => setSelectedId(r.corpusId)}
              >
                <div className="corpus-chip-top">
                  <span className="corpus-chip-name">{r.name}</span>
                  <span className="pill">{r.category}</span>
                </div>
                <div className="corpus-chip-meta">
                  {formatBytes(r.sizeBytes)} · H0 {r.entropy.shannonH0.toFixed(2)}b · best:{' '}
                  <span className="text-emerald">
                    {winner ? `${winner.label.split(' ')[0]} ${winner.ratio?.toFixed(2) ?? '—'}x` : 'empty'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Corpus Detailed Breakdown */}
      {selected && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">{selected.name}</h3>
              <p className="panel-sub">{selected.description}</p>
            </div>
            <span className="pill pill-cyan">{selected.expectedWinnerNote}</span>
          </div>

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Shannon Entropy H0</div>
              <div className="kpi-value text-cyan">
                {selected.entropy.shannonH0.toFixed(3)}{' '}
                <span style={{ fontSize: 13 }} className="text-muted">
                  bits/B
                </span>
              </div>
              <div className="kpi-note">
                i.i.d. H0 floor:{' '}
                <strong>{selected.entropy.theoreticalMinBytesH0.toFixed(0)} B</strong> (
                {selected.entropy.theoreticalMaxRatioH0?.toFixed(2) ?? '∞'}x max)
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Plug-in Markov H1</div>
              <div className="kpi-value text-violet">
                {selected.entropy.markovH1.toFixed(3)}{' '}
                <span style={{ fontSize: 13 }} className="text-muted">
                  bits/B
                </span>
              </div>
              <div className="kpi-note">
                {selected.entropy.h1SampleSparse
                  ? '⚠ Sparse sample (n < 65,536): downward finite-sample bias!'
                  : 'Dense order-1 pair sample'}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Exact Palindrome Coverage</div>
              <div className="kpi-value text-emerald">
                {(selected.manacherExact.unionCoverageRatio * 100).toFixed(1)}%
              </div>
              <div className="kpi-note">
                {selected.manacherExact.maximalCount} maximal (≥4B) · longest{' '}
                <strong>{selected.manacherExact.longest?.length ?? 0} B</strong>
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">DNA-RC Coverage (≥6B)</div>
              <div className="kpi-value text-amber">
                {(selected.manacherDnaRc.unionCoverageRatio * 100).toFixed(1)}%
              </div>
              <div className="kpi-note">
                {selected.manacherDnaRc.maximalCount} inverted repeats · longest{' '}
                <strong>{selected.manacherDnaRc.longest?.length ?? 0} B</strong>
              </div>
            </div>
          </div>

          {/* E10 Byte Structure Stacked Bar */}
          {selected.sizeBytes > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="panel-header">
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-1)' }}>
                  E10 Byte-Level Decomposition (
                  {selected.e10Breakdown.passesUsed === 0
                    ? '0 folds — raw fallback payload'
                    : `${selected.e10Breakdown.passesUsed} folding pass(es)`}
                  )
                </span>
                <span className="mono text-muted" style={{ fontSize: 11.5 }}>
                  +42 B container framing (10 B hdr + 32 B SHA-256) reported separately in table
                </span>
              </div>
              {(() => {
                const bd = selected.e10Breakdown;
                const total = Math.max(
                  1,
                  bd.savedByFoldingBytes + bd.foldedHalfBytes + bd.literalBytes + bd.tokenHeaderBytes,
                );
                const pct = (v: number) => `${((v / total) * 100).toFixed(2)}%`;
                return (
                  <>
                    <div className="stack-bar" role="img" aria-label="E10 byte breakdown stacked bar">
                      <div
                        className="stack-seg"
                        style={{ width: pct(bd.savedByFoldingBytes), background: '#10b981' }}
                        title={`Eliminated by mirror folding: ${bd.savedByFoldingBytes} B`}
                      />
                      <div
                        className="stack-seg"
                        style={{ width: pct(bd.foldedHalfBytes), background: '#38bdf8' }}
                        title={`Stored half-string / seed bytes: ${bd.foldedHalfBytes} B`}
                      />
                      <div
                        className="stack-seg"
                        style={{ width: pct(bd.tokenHeaderBytes), background: '#a78bfa' }}
                        title={`Token headers (tags + varints): ${bd.tokenHeaderBytes} B`}
                      />
                      <div
                        className="stack-seg"
                        style={{ width: pct(bd.literalBytes), background: '#f59e0b' }}
                        title={`Literal residue bytes: ${bd.literalBytes} B`}
                      />
                    </div>
                    <div className="legend-row">
                      <span className="legend-item">
                        <span className="legend-swatch" style={{ background: '#10b981' }} />
                        Saved by Folding: <strong>{bd.savedByFoldingBytes} B</strong>
                      </span>
                      <span className="legend-item">
                        <span className="legend-swatch" style={{ background: '#38bdf8' }} />
                        Stored Folded Half: <strong>{bd.foldedHalfBytes} B</strong>
                      </span>
                      <span className="legend-item">
                        <span className="legend-swatch" style={{ background: '#a78bfa' }} />
                        Token Headers: <strong>{bd.tokenHeaderBytes} B</strong>
                      </span>
                      <span className="legend-item">
                        <span className="legend-swatch" style={{ background: '#f59e0b' }} />
                        Literal Residue: <strong>{bd.literalBytes} B</strong>
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Codec Results Table */}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Codec</th>
                  <th className="num">Wire Bytes</th>
                  <th className="num">Payload Only</th>
                  <th className="num">Ratio</th>
                  <th className="num">Bits/Byte</th>
                  <th className="num">Savings</th>
                  <th className="num">Enc / Dec (ms)</th>
                  <th>Framing Transparency</th>
                  <th>Integrity</th>
                </tr>
              </thead>
              <tbody>
                {selected.codecs.map((c) => {
                  const isBest = c.codecId === selected.bestCodecId;
                  return (
                    <tr key={c.codecId} className={isBest ? 'winner-row' : ''}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            className="legend-swatch"
                            style={{ background: CODEC_COLORS[c.codecId] }}
                          />
                          <div>
                            <div style={{ fontWeight: 700, color: 'var(--text-0)' }}>
                              {c.label}{' '}
                              {isBest && (
                                <span className="pill pill-emerald" style={{ marginLeft: 4 }}>
                                  Winner
                                </span>
                              )}
                            </div>
                            <div className="text-muted" style={{ fontSize: 11 }}>
                              {c.detail}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="num">{c.available ? c.compressedBytes.toLocaleString() : '—'}</td>
                      <td className="num text-muted">
                        {c.available ? c.payloadOnlyBytes.toLocaleString() : '—'}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {c.ratio !== null ? `${c.ratio.toFixed(3)}x` : '—'}
                      </td>
                      <td className="num">{c.bitsPerByte !== null ? c.bitsPerByte.toFixed(2) : '—'}</td>
                      <td
                        className={`num ${
                          c.spaceSavingsPct === null
                            ? ''
                            : c.spaceSavingsPct >= 0
                              ? 'text-emerald'
                              : 'text-rose'
                        }`}
                      >
                        {c.spaceSavingsPct !== null
                          ? `${c.spaceSavingsPct >= 0 ? '+' : ''}${c.spaceSavingsPct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="num text-muted">
                        {c.available ? `${c.encodeMs.toFixed(2)} / ${c.decodeMs.toFixed(2)}` : '—'}
                      </td>
                      <td className="text-muted" style={{ fontSize: 11.5 }}>
                        {c.framingNote}
                      </td>
                      <td>
                        {c.available && c.roundTripVerified ? (
                          <span className="pill pill-emerald">
                            <CheckCircle2 size={11} />
                            SHA-256
                          </span>
                        ) : (
                          <span className="pill pill-rose">
                            <AlertTriangle size={11} />
                            {c.available ? 'Failed' : 'N/A'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mono text-muted" style={{ fontSize: 11, wordBreak: 'break-all' }}>
            Source SHA-256: {selected.sha256Hex}
          </div>
        </section>
      )}
    </div>
  );
};
