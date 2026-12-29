import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Dna,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  E10_HEADER_BYTES,
  E10_TRAILER_BYTES,
  encodeE10,
  verifyE10Container,
} from '../core/e10Codec.ts';
import { bytesToUtf8, utf8ToBytes } from '../core/entropy.ts';
import { bytesEqual, bytesToHex } from '../core/sha256.ts';

interface CodecPreset {
  label: string;
  text: string;
  allowDnaRc: boolean;
  maxPasses: number;
}

const PRESETS: CodecPreset[] = [
  {
    label: 'Long Palindrome',
    text: 'TheQuickBrownFoxJumpsOverTheLazyDog!goDyzaLehTrevOspmuJxoFnworBkciuQehT',
    allowDnaRc: false,
    maxPasses: 4,
  },
  {
    label: 'Recursive 3-Fold',
    text: (() => {
      const rev = (s: string) => Array.from(s).reverse().join('');
      let s = 'Ab9$xQ!2#mZ@7&pL';
      for (let i = 0; i < 3; i++) s = s + rev(s);
      return s;
    })(),
    allowDnaRc: false,
    maxPasses: 8,
  },
  {
    label: 'DNA Stem-Loop Hairpin',
    text: 'ACGTACGTTAGCGCTTAACCGGTTAAGGCCTTAGCTAGCGCTAGCTAG_LOOP_CTAGCTAGCGCTAGCTAAGGCCTTAACCGGTTAAGCGCTAACGTACGT',
    allowDnaRc: true,
    maxPasses: 4,
  },
  {
    label: 'Plain Non-Palindromic',
    text: 'Standard English text expands cleanly under E10 framing because there are no long palindromes.',
    allowDnaRc: false,
    maxPasses: 4,
  },
];

function previewAscii(bytes: Uint8Array, limit = 40): string {
  const sliced = bytes.slice(0, limit);
  let s = '';
  for (let i = 0; i < sliced.length; i++) {
    const b = sliced[i];
    s += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
  }
  return bytes.length > limit ? `${s}…` : s;
}

export const CodecInspector: React.FC = () => {
  const [text, setText] = useState(PRESETS[0].text);
  const [allowDnaRc, setAllowDnaRc] = useState(false);
  const [maxPasses, setMaxPasses] = useState(4);
  const [tamperOffset, setTamperOffset] = useState<number | null>(null);

  const inputBytes = useMemo(() => utf8ToBytes(text), [text]);

  const encoded = useMemo(
    () =>
      encodeE10(inputBytes, {
        allowDnaRc,
        maxPasses,
        previewTokenLimit: 32,
      }),
    [inputBytes, allowDnaRc, maxPasses],
  );

  const activeWire = useMemo(() => {
    if (tamperOffset === null) return encoded.bytes;
    const copy = encoded.bytes.slice();
    const idx = Math.max(0, Math.min(copy.length - 1, tamperOffset));
    copy[idx] ^= 0x01;
    return copy;
  }, [encoded.bytes, tamperOffset]);

  const verify = useMemo(() => verifyE10Container(activeWire), [activeWire]);
  const exactByteMatch =
    verify.decoded !== null && bytesEqual(verify.decoded, inputBytes);

  const hexMagic = bytesToHex(activeWire.slice(0, 4)).match(/.{1,2}/g)?.join(' ') ?? '';
  const hexMeta = bytesToHex(activeWire.slice(4, E10_HEADER_BYTES)).match(/.{1,2}/g)?.join(' ') ?? '';
  const payloadEnd = Math.max(E10_HEADER_BYTES, activeWire.length - E10_TRAILER_BYTES);
  const rawPayloadHex = bytesToHex(activeWire.slice(E10_HEADER_BYTES, Math.min(payloadEnd, E10_HEADER_BYTES + 128)));
  const hexPayload = rawPayloadHex.match(/.{1,2}/g)?.join(' ') ?? '';
  const payloadTruncated = payloadEnd - E10_HEADER_BYTES > 128;
  const hexSha = bytesToHex(activeWire.slice(payloadEnd)).match(/.{1,2}/g)?.join(' ') ?? '';

  const ratio =
    inputBytes.length > 0 && encoded.bytes.length > 0
      ? inputBytes.length / encoded.bytes.length
      : null;
  const payloadRatio =
    inputBytes.length > 0 && encoded.payloadBytes > 0
      ? inputBytes.length / encoded.payloadBytes
      : null;

  const firstPass = encoded.passStats[0] ?? null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Lock size={16} className="text-emerald" />
              E10 Reversible Wire Format Inspector
            </h2>
            <p className="panel-sub">
              Encode arbitrary UTF-8 input into real <code>E10\x01</code> binary containers, inspect
              the pass-by-pass token stream, and flip a bit to test SHA-256 tamper detection.
            </p>
          </div>
          <div className="toolbar">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setText(p.text);
                  setAllowDnaRc(p.allowDnaRc);
                  setMaxPasses(p.maxPasses);
                  setTamperOffset(null);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field-label" htmlFor="codec-input">
          Plaintext Input (UTF-8 → raw bytes):
        </label>
        <textarea
          id="codec-input"
          className="field-textarea"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setTamperOffset(null);
          }}
        />

        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div className="toolbar">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={allowDnaRc}
                onChange={(e) => {
                  setAllowDnaRc(e.target.checked);
                  setTamperOffset(null);
                }}
              />
              <Dna size={13} className="text-violet" />
              Enable DNA Watson–Crick Reverse-Complement Tokens (<code>RC_EVEN</code> / <code>RC_ODD</code>)
            </label>
            <label className="field-label" htmlFor="codec-passes" style={{ marginLeft: 8 }}>
              Max Passes:
              <select
                id="codec-passes"
                className="field-select mono"
                style={{ padding: '4px 8px', fontSize: 12 }}
                value={maxPasses}
                onChange={(e) => {
                  setMaxPasses(Number(e.target.value));
                  setTamperOffset(null);
                }}
              >
                {[1, 2, 3, 4, 6, 8].map((p) => (
                  <option key={p} value={p}>
                    {p} {p === 1 ? '(Single Pass)' : '(Recursive)'}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="toolbar">
            {tamperOffset === null ? (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  const mid = Math.min(
                    encoded.bytes.length - 1,
                    E10_HEADER_BYTES + Math.floor(encoded.payloadBytes / 2),
                  );
                  setTamperOffset(mid);
                }}
              >
                <Zap size={13} />
                Flip 1 Bit (Tamper Test)
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setTamperOffset(null)}
              >
                Restore Clean Container
              </button>
            )}
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Original Input</div>
            <div className="kpi-value">{inputBytes.length} B</div>
            <div className="kpi-note">{encoded.passesUsed} folding pass(es) applied</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Payload Only (No Framing)</div>
            <div className="kpi-value text-emerald">
              {encoded.payloadBytes} B{' '}
              <span style={{ fontSize: 13 }} className="text-muted">
                {payloadRatio !== null ? `(${payloadRatio.toFixed(2)}x)` : ''}
              </span>
            </div>
            <div className="kpi-note">Pure folded token stream</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Full Wire Container</div>
            <div className="kpi-value text-cyan">
              {encoded.bytes.length} B{' '}
              <span style={{ fontSize: 13 }} className="text-muted">
                {ratio !== null ? `(${ratio.toFixed(2)}x)` : ''}
              </span>
            </div>
            <div className="kpi-note">10 B header + payload + 32 B SHA-256</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Round-Trip Status</div>
            <div
              className={`kpi-value ${verify.sha256Verified && exactByteMatch ? 'text-emerald' : 'text-rose'}`}
              style={{ fontSize: 18, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {verify.sha256Verified && exactByteMatch ? (
                <>
                  <ShieldCheck size={20} /> VERIFIED
                </>
              ) : (
                <>
                  <ShieldAlert size={20} /> REJECTED
                </>
              )}
            </div>
            <div className="kpi-note">
              {tamperOffset !== null
                ? `Bit flipped at byte offset ${tamperOffset}`
                : 'Byte-exact SHA-256 match'}
            </div>
          </div>
        </div>

        {/* Verification Callout */}
        {verify.sha256Verified && exactByteMatch ? (
          <div className="callout callout-emerald">
            <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} className="text-emerald" />
            Decoded <strong>{verify.decoded?.length ?? 0}</strong> bytes identically matching input.{' '}
            SHA-256: <code style={{ fontSize: 11 }}>{verify.actualSha256}</code>
          </div>
        ) : (
          <div className="callout callout-rose" role="alert">
            <ShieldAlert size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            <strong>Tamper detected!</strong> {verify.error}
          </div>
        )}
      </section>

      {/* Pass-by-Pass + Token Stream */}
      <div className="two-col">
        <section className="panel">
          <div>
            <h3 className="panel-title">Pass-by-Pass Shrinkage</h3>
            <p className="panel-sub">
              Each pass stops immediately if encoding would fail to strictly reduce byte length.
            </p>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Pass</th>
                  <th className="num">In (B)</th>
                  <th className="num">Out (B)</th>
                  <th className="num">Saved (B)</th>
                  <th className="num">Folds (RC)</th>
                </tr>
              </thead>
              <tbody>
                {encoded.passStats.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted" style={{ textAlign: 'center', padding: 16 }}>
                      Pass 1 did not shrink input — container stores <code>passes=0</code> raw payload honestly.
                    </td>
                  </tr>
                ) : (
                  encoded.passStats.map((ps) => (
                    <tr key={ps.passIndex}>
                      <td className="mono">#{ps.passIndex}</td>
                      <td className="num">{ps.inputBytes}</td>
                      <td className="num text-emerald">{ps.outputBytes}</td>
                      <td className="num text-emerald">+{ps.foldedBytesSaved}</td>
                      <td className="num">
                        {ps.palindromesFolded}{' '}
                        <span className="text-violet">({ps.rcPalindromesFolded})</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div>
            <h3 className="panel-title">Pass 1 Token Stream</h3>
            <p className="panel-sub">
              {firstPass
                ? `Showing ${firstPass.tokensPreview.length} of ${firstPass.totalTokenCount} token(s).`
                : 'Raw payload (no palindrome tokens emitted).'}
            </p>
          </div>
          <div className="token-list" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {!firstPass ? (
              <div className="token-card tok-lit">
                <span className="text-amber">RAW_PASSTHROUGH ({inputBytes.length} B)</span>
                <span className="text-muted">{previewAscii(inputBytes, 64) || '(empty)'}</span>
              </div>
            ) : (
              firstPass.tokensPreview.map((tok, i) => {
                const isRc = tok.kind === 'RC_EVEN' || tok.kind === 'RC_ODD';
                const isPal = tok.kind === 'PAL_EVEN' || tok.kind === 'PAL_ODD';
                const cls = isRc ? 'tok-rc' : isPal ? 'tok-pal' : 'tok-lit';
                const color = isRc ? 'text-violet' : isPal ? 'text-emerald' : 'text-amber';
                return (
                  <div key={`${tok.kind}-${i}`} className={`token-card ${cls}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <strong className={color}>{tok.kind}</strong>
                      <span className="text-muted">
                        {tok.encodedSize}B → {tok.outputLength}B
                      </span>
                    </div>
                    <span style={{ color: 'var(--text-1)' }}>
                      {previewAscii(tok.payload, 28)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Wire Hex Dump */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Wire Container Hex Anatomy</h3>
            <p className="panel-sub">
              Format: <code>Magic (4B) · Flags (1B) · Passes (1B) · OrigLen BE (4B) · Payload · SHA-256 (32B)</code>
            </p>
          </div>
          <div className="legend-row">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#38bdf8' }} /> Magic <code>E10\x01</code>
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#f59e0b' }} /> Meta (6B)
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#34d399' }} /> Payload
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: '#a78bfa' }} /> SHA-256 Trailer
            </span>
          </div>
        </div>
        <div className="hex-dump">
          <span className="hex-magic">{hexMagic}</span>{' '}
          <span className="hex-meta">{hexMeta}</span>{' '}
          {hexPayload && (
            <>
              <span className="hex-payload">{hexPayload}</span>
              {payloadTruncated && <span className="text-muted"> …[truncated]…</span>}{' '}
            </>
          )}
          <span className="hex-sha">{hexSha}</span>
        </div>
        {verify.decoded !== null && (
          <div className="text-muted" style={{ fontSize: 11.5 }}>
            Decoded preview:{' '}
            <code>
              {(() => {
                const chars = Array.from(bytesToUtf8(verify.decoded));
                if (chars.length === 0) return '(empty)';
                return chars.length > 96 ? `${chars.slice(0, 96).join('')}…` : chars.join('');
              })()}
            </code>
          </div>
        )}
      </section>
    </div>
  );
};
