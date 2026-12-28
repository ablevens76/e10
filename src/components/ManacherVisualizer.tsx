import React, { useEffect, useMemo, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Dna,
  ScanLine,
} from 'lucide-react';
import { traceManacherText } from '../core/manacher.ts';
import type { MatchMode } from '../core/types.ts';

interface Preset {
  label: string;
  text: string;
  mode: MatchMode;
}

const PRESETS: Preset[] = [
  { label: 'abacaba', text: 'abacaba', mode: 'exact' },
  { label: 'bananas', text: 'bananas', mode: 'exact' },
  { label: 'EcoRI GAATTC', text: 'ATGAATTCGGA', mode: 'dna-rc' },
  { label: 'Stem-Loop GAAXTTC', text: 'CCGAAXTTCGG', mode: 'dna-rc' },
  { label: 'Watson-Crick 12mer', text: 'ACGAATATTCGT', mode: 'dna-rc' },
  { label: 'Unicode Emoji', text: '🔥🌊⭐🌊🔥', mode: 'exact' },
  { label: 'Worst-Case Run', text: 'aaaaaaaaaa', mode: 'exact' },
];

export const ManacherVisualizer: React.FC = () => {
  const [inputText, setInputText] = useState('abacaba');
  const [mode, setMode] = useState<MatchMode>('exact');
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(550);

  const trace = useMemo(() => traceManacherText(inputText, mode, 40), [inputText, mode]);
  const maxStep = Math.max(0, trace.steps.length - 1);

  const clampedStep = Math.min(stepIdx, maxStep);
  const current = trace.steps[clampedStep] ?? null;

  useEffect(() => {
    if (!isPlaying) return;
    if (clampedStep >= maxStep) {
      setIsPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      setStepIdx((prev) => Math.min(prev + 1, maxStep));
    }, speedMs);
    return () => window.clearTimeout(id);
  }, [isPlaying, clampedStep, maxStep, speedMs]);

  const applyPreset = (preset: Preset) => {
    setIsPlaying(false);
    setMode(preset.mode);
    setInputText(preset.text);
    setStepIdx(0);
  };

  const handleTextChange = (val: string) => {
    setIsPlaying(false);
    setInputText(val);
    setStepIdx(0);
  };

  const handleModeChange = (nextMode: MatchMode) => {
    setIsPlaying(false);
    setMode(nextMode);
    setStepIdx(0);
  };

  // Virtual sentinel tape: index 0='^', odd='#', even=token, last='$'
  const cells = useMemo(() => {
    const out: { idx: number; label: string; kind: 'guard' | 'sep' | 'char' }[] = [];
    out.push({ idx: 0, label: '^', kind: 'guard' });
    for (let k = 0; k < trace.tokens.length; k++) {
      out.push({ idx: 2 * k + 1, label: '#', kind: 'sep' });
      out.push({ idx: 2 * k + 2, label: trace.tokens[k], kind: 'char' });
    }
    out.push({ idx: 2 * trace.tokens.length + 1, label: '#', kind: 'sep' });
    out.push({ idx: 2 * trace.tokens.length + 2, label: '$', kind: 'guard' });
    return out;
  }, [trace.tokens]);

  const sortedIntervals = useMemo(
    () => [...trace.intervals].sort((a, b) => b.length - a.length || a.start - b.start).slice(0, 14),
    [trace.intervals],
  );

  // Arc diagram SVG geometry for the token array
  const cellStep = 34;
  const arcPadX = 28;
  const n = trace.tokens.length;
  const arcWidth = Math.max(320, n * cellStep + arcPadX * 2);
  const longestLen = sortedIntervals[0]?.length ?? 0;
  const arcHeight = Math.max(120, Math.min(230, 58 + longestLen * 12));
  const baselineY = arcHeight - 34;

  const cmpSavingsPct =
    trace.bruteForceComparisons > 0
      ? ((1 - trace.totalComparisons / trace.bruteForceComparisons) * 100).toFixed(1)
      : '0.0';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Controls Panel */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <ScanLine size={16} className="text-emerald" />
              Exact O(n) Manacher Trace Visualizer
            </h2>
            <p className="panel-sub">
              Step through center <code>C</code>, right boundary <code>R</code>, mirror{' '}
              <code>2C − i</code>, and live comparison counts vs. naive expand-around-center.
            </p>
          </div>
          <div className="toolbar" role="group" aria-label="Matching mode">
            <button
              type="button"
              className={`btn btn-sm ${mode === 'exact' ? 'btn-active' : ''}`}
              aria-pressed={mode === 'exact'}
              onClick={() => handleModeChange('exact')}
            >
              Exact Mirror
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'dna-rc' ? 'btn-active' : ''}`}
              aria-pressed={mode === 'dna-rc'}
              onClick={() => handleModeChange('dna-rc')}
            >
              <Dna size={13} />
              DNA Rev-Comp
            </button>
          </div>
        </div>

        <div className="toolbar">
          <label className="field-label" htmlFor="manacher-input">
            Sequence:
          </label>
          <input
            id="manacher-input"
            type="text"
            className="field-input mono"
            style={{ flex: '1 1 240px' }}
            value={inputText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Enter text, DNA motif, or emoji palindrome..."
          />
        </div>

        <div className="toolbar" aria-label="Sequence presets">
          <span className="text-muted" style={{ fontSize: 11.5, fontWeight: 600 }}>
            Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="btn btn-sm"
              onClick={() => applyPreset(p)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {trace.truncated && (
          <div className="callout callout-amber">
            Input has <strong>{trace.originalLength}</strong> code points; visual trace is capped at{' '}
            <strong>40</strong> tokens so every cell stays legible at 60 fps. Full-size inputs run
            unbounded in the Benchmark &amp; Codec tabs.
          </div>
        )}

        {/* Playback Controls */}
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div className="toolbar">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setIsPlaying(false);
                setStepIdx(0);
              }}
              disabled={trace.steps.length === 0 || clampedStep === 0}
              aria-label="Reset trace"
            >
              <RotateCcw size={13} />
              Reset
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setIsPlaying(false);
                setStepIdx((p) => Math.max(0, p - 1));
              }}
              disabled={trace.steps.length === 0 || clampedStep === 0}
              aria-label="Previous step"
            >
              <SkipBack size={13} />
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                if (clampedStep >= maxStep) setStepIdx(0);
                setIsPlaying((p) => !p);
              }}
              disabled={trace.steps.length === 0}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
              {isPlaying ? 'Pause' : clampedStep >= maxStep && maxStep > 0 ? 'Replay' : 'Play'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setIsPlaying(false);
                setStepIdx((p) => Math.min(maxStep, p + 1));
              }}
              disabled={trace.steps.length === 0 || clampedStep >= maxStep}
              aria-label="Next step"
            >
              <SkipForward size={13} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setIsPlaying(false);
                setStepIdx(maxStep);
              }}
              disabled={trace.steps.length === 0 || clampedStep >= maxStep}
            >
              Jump End
            </button>
          </div>

          <div className="toolbar">
            <label htmlFor="manacher-speed" className="field-label">
              Speed:
            </label>
            <select
              id="manacher-speed"
              className="field-select mono"
              style={{ padding: '4px 8px', fontSize: 12 }}
              value={speedMs}
              onChange={(e) => setSpeedMs(Number(e.target.value))}
            >
              <option value={950}>Slow (950ms)</option>
              <option value={550}>Normal (550ms)</option>
              <option value={220}>Fast (220ms)</option>
              <option value={90}>Turbo (90ms)</option>
            </select>
            <span className="pill pill-cyan">
              Step {trace.steps.length === 0 ? 0 : clampedStep + 1} / {trace.steps.length}
            </span>
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Active Center i / Mirror</div>
            <div className="kpi-value text-cyan">
              {current ? `i=${current.i}` : '—'}{' '}
              <span className="text-violet" style={{ fontSize: 15 }}>
                {current && current.mirror !== null ? `(m=${current.mirror})` : '(no mirror)'}
              </span>
            </div>
            <div className="kpi-note">
              {current ? `C=${current.c} → ${current.nextC}  ·  R=${current.r} → ${current.nextR}` : 'Empty input'}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Radius P[i]</div>
            <div className="kpi-value text-emerald">{current ? current.finalRadius : 0}</div>
            <div className="kpi-note">
              {current
                ? `Seeded ${current.initialRadius} · +${current.stepComparisons} element cmp`
                : 'No comparisons'}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Comparisons (Manacher)</div>
            <div className="kpi-value">
              {current ? current.totalComparisons : 0}{' '}
              <span className="text-muted" style={{ fontSize: 14 }}>
                / {trace.totalComparisons} total
              </span>
            </div>
            <div className="kpi-note">
              Exact brute force: <strong>{trace.bruteForceComparisons}</strong> cmp (
              <span className="text-emerald">{cmpSavingsPct}%</span> saved)
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Maximal Palindromes (≥2)</div>
            <div className="kpi-value text-amber">{trace.intervals.length}</div>
            <div className="kpi-note">
              Longest length: <strong>{longestLen}</strong>
            </div>
          </div>
        </div>

        {/* Step Explanation */}
        {current ? (
          <div className="callout callout-cyan mono" style={{ fontSize: 12 }}>
            {current.note}
          </div>
        ) : (
          <div className="callout">Enter one or more characters above to trace Manacher&apos;s algorithm.</div>
        )}

        {/* Virtual Sentinel Tape */}
        {cells.length > 0 && current && (
          <>
            <div className="legend-row">
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: '#38bdf8' }} /> Center <code>i</code>
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: '#a78bfa' }} /> Mirror <code>2C − i</code>
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: '#10b981' }} /> Active span <code>[i − P[i], i + P[i]]</code>
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: '#f59e0b' }} /> Rightmost <code>C</code> underline &amp; <code>R</code> wall
              </span>
            </div>
            <div className="tape-scroll">
              <div className="tape-grid">
                {/* Index Row */}
                <div className="tape-row" aria-hidden="true">
                  {cells.map((cell) => (
                    <div
                      key={`idx-${cell.idx}`}
                      className={`tape-idx ${cell.kind === 'sep' ? 'is-sep' : cell.kind === 'guard' ? 'is-guard' : ''}`}
                    >
                      {cell.idx}
                    </div>
                  ))}
                </div>

                {/* Transformed String Row */}
                <div className="tape-row" role="list" aria-label="Transformed Manacher tape">
                  {cells.map((cell) => {
                    const isI = cell.idx === current.i;
                    const isMirror = current.mirror !== null && cell.idx === current.mirror;
                    const isC = current.nextC > 0 && cell.idx === current.nextC;
                    const isR = current.nextR > 0 && cell.idx === current.nextR;
                    const inPal =
                      current.finalRadius > 0 &&
                      cell.idx >= current.i - current.finalRadius &&
                      cell.idx <= current.i + current.finalRadius;

                    const cls = [
                      'tape-cell',
                      cell.kind === 'sep' ? 'is-sep' : cell.kind === 'guard' ? 'is-guard' : '',
                      inPal ? 'in-active-pal' : '',
                      isI ? 'is-center-i' : '',
                      isMirror ? 'is-mirror' : '',
                      isC ? 'is-center-c' : '',
                      isR ? 'is-boundary-r' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <div
                        key={`cell-${cell.idx}`}
                        role="listitem"
                        className={cls}
                        title={`T[${cell.idx}] = ${cell.label}, P[${cell.idx}] = ${current.radii[cell.idx] ?? 0}`}
                      >
                        {cell.label}
                      </div>
                    );
                  })}
                </div>

                {/* Radii Row */}
                <div className="tape-row" aria-label="Computed radii P array">
                  {cells.map((cell) => {
                    const val = cell.idx <= current.i ? current.radii[cell.idx] : undefined;
                    return (
                      <div
                        key={`rad-${cell.idx}`}
                        className={`tape-rad ${cell.kind === 'sep' ? 'is-sep' : cell.kind === 'guard' ? 'is-guard' : ''} ${val === 0 ? 'is-zero' : ''}`}
                      >
                        {val === undefined ? '·' : val}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Arc Diagram + Maximal Palindrome List */}
      <div className="two-col">
        <section className="panel">
          <div>
            <h3 className="panel-title">Symmetry Arc Map</h3>
            <p className="panel-sub">
              Top {sortedIntervals.length} maximal {mode === 'dna-rc' ? 'Watson–Crick inverted repeats' : 'palindromes'} (length ≥ 2).
            </p>
          </div>
          <div className="chart-box" style={{ overflowX: 'auto' }}>
            {n === 0 ? (
              <div className="text-muted" style={{ padding: 20, textAlign: 'center' }}>
                No tokens to display.
              </div>
            ) : (
              <svg
                width={arcWidth}
                height={arcHeight}
                viewBox={`0 0 ${arcWidth} ${arcHeight}`}
                role="img"
                aria-label="Palindrome symmetry arc diagram"
              >
                {/* Arcs */}
                {sortedIntervals.map((iv, idx) => {
                  const x1 = arcPadX + iv.start * cellStep + cellStep / 2;
                  const x2 = arcPadX + (iv.end - 1) * cellStep + cellStep / 2;
                  const rx = Math.max(8, (x2 - x1) / 2);
                  const ry = Math.max(12, Math.min(baselineY - 12, rx * 0.62 + 8));
                  const isActive = current && iv.transformedCenter === current.i;
                  const stroke = isActive
                    ? '#38bdf8'
                    : mode === 'dna-rc'
                      ? idx % 2 === 0
                        ? '#a78bfa'
                        : '#34d399'
                      : idx % 2 === 0
                        ? '#10b981'
                        : '#38bdf8';
                  return (
                    <path
                      key={`${iv.transformedCenter}-${iv.start}`}
                      d={`M ${x1} ${baselineY - 10} A ${rx} ${ry} 0 0 1 ${x2} ${baselineY - 10}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isActive ? 2.8 : 1.7}
                      opacity={isActive ? 1 : 0.68}
                    />
                  );
                })}
                {/* Token baseline */}
                {trace.tokens.map((tok, k) => {
                  const x = arcPadX + k * cellStep + cellStep / 2;
                  return (
                    <g key={`tok-${k}`}>
                      <rect
                        x={x - 13}
                        y={baselineY - 6}
                        width={26}
                        height={24}
                        rx={4}
                        fill="#121824"
                        stroke="#253449"
                      />
                      <text
                        x={x}
                        y={baselineY + 10}
                        fill="#edf2f9"
                        fontSize={12}
                        fontFamily="ui-monospace, Consolas, monospace"
                        fontWeight={700}
                        textAnchor="middle"
                      >
                        {tok}
                      </text>
                      <text
                        x={x}
                        y={baselineY + 30}
                        fill="#64748b"
                        fontSize={9}
                        fontFamily="ui-monospace, Consolas, monospace"
                        textAnchor="middle"
                      >
                        {k}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </section>

        <section className="panel">
          <div>
            <h3 className="panel-title">Detected Maximal Intervals</h3>
            <p className="panel-sub">Click any row to jump directly to its Manacher step.</p>
          </div>
          <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Span [s, e)</th>
                  <th>Parity</th>
                  <th className="num">Length</th>
                  <th>Substring</th>
                </tr>
              </thead>
              <tbody>
                {sortedIntervals.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-muted" style={{ textAlign: 'center', padding: 18 }}>
                      No palindromes of length ≥ 2 found in {mode} mode.
                    </td>
                  </tr>
                ) : (
                  sortedIntervals.map((iv) => {
                    const sub = trace.tokens.slice(iv.start, iv.end).join('');
                    const targetStep = iv.transformedCenter - 1;
                    return (
                      <tr key={`row-${iv.transformedCenter}`}>
                        <td className="mono">
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '2px 7px', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                            onClick={() => {
                              setIsPlaying(false);
                              setStepIdx(targetStep);
                            }}
                            aria-label={`Jump to step ${targetStep + 1} for span ${iv.start} to ${iv.end}`}
                          >
                            [{iv.start}, {iv.end})
                          </button>
                        </td>
                        <td>
                          <span className={`pill ${iv.isEven ? 'pill-cyan' : 'pill-emerald'}`}>
                            {iv.isEven ? 'EVEN' : 'ODD'}
                          </span>
                        </td>
                        <td className="num">{iv.length}</td>
                        <td className="mono text-emerald">{sub}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
