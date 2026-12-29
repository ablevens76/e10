# E10 Upgrade Audit — Forensic Review, Critique 1 & Round 2 Hardening

**Repository:** `e10` (`E10 Palindromic Structure & Compression Lab` v2.0.0)
**Owner:** Aaron Blevens (`ablevens76`)
**Date:** 2026-12-27

---

## 1. Original Intent vs. Pre-Upgrade Reality (All 15 Legacy Files Audited)

| Legacy File | Pre-Upgrade Reality | Issue Severity | Resolution |
| :--- | :--- | :--- | :--- |
| `README.md` | Google AI Studio boilerplate with external GitHub asset banner and unused `GEMINI_API_KEY` instructions. | High | Rewritten from scratch with local `docs/assets/banner.svg`, Mermaid architecture, real benchmark table, Shannon notes, and MIT credit. |
| `vite.config.ts` | Exposed `process.env.API_KEY` and `process.env.GEMINI_API_KEY` via `define` despite zero Gemini calls; bound `host: '0.0.0.0'`. | Critical (Secret Exposure) | Stripped all env-key injection and `0.0.0.0`; clean offline config with `base: './'`. |
| `index.html` | Loaded Tailwind CSS from `cdn.tailwindcss.com` and React/Recharts/Lucide from `aistudiocdn.com` importmap; lacked `<script type="module">` entry and favicon. | Critical (Broken Offline/Standalone) | Removed all CDNs and importmap; wired local `/src/main.tsx` and `./favicon.svg`. |
| `index.tsx` | Standard React 19 mount (relied on root path). | Low | Migrated cleanly to `src/main.tsx` with `src/index.css`. |
| `metadata.json` | Unused AI Studio manifest describing simulation & roadmap tracking. | Low | Removed. |
| `package.json` | Included heavy `recharts` (`^3.4.1`) with no `typecheck`, `lint`, or `test` scripts. | Medium | Dropped `recharts`; added strict `typecheck`, `lint`, and Node 24 native `test` scripts. |
| `tsconfig.json` | Missing `"strict": true`; enabled `allowJs`, `experimentalDecorators`, `useDefineForClassFields: false`. | Medium | Enabled full `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`. |
| `types.ts` | Contained `Simulation Only`, `Zstd-Fallback`, fake `energyJoules`, `isSimulated`, unused `LLM Model`/`Audio` enums. | Medium | Replaced with strict `src/core/types.ts` containing zero simulation flags. |
| `services/dataGen.ts` | Dead code (never imported); used unseeded `Math.random()` and surrogate-pair-breaking `.split('').reverse()`. | Low | Replaced with deterministic `mulberry32` PRNG and 6 curated scientific corpora in `src/core/corpora.ts`. |
| `services/mathUtils.ts` | (1) `estimateCompetitors()` fabricated fake Zstd/LZ4 ratios & speeds from entropy buckets. (2) `getZstdFallbackMetrics()` bumped a fake ratio to `realGzipRatio * 1.05`. (3) `runRealE10Compression()` had NO encoder/decoder and discarded palindrome half-strings (claiming `4 bytes` per arbitrary palindrome, violating Shannon's theorem!). (4) `calculatePalindromeDensity()` summed overlapping radii (exceeding `300%` on repeats!). (5) `measureBrowserGzip()` divided UTF-16 `.length` by UTF-8 `blob.size`, could produce `Infinity` MB/s, and faked `length * 0.6` on error. (6) Fabricated `algorithmicEnergy` without units. | Critical (Scientific Fraud / Bugs) | Replaced with verified `src/core/manacher.ts`, `src/core/e10Codec.ts`, `src/core/competitors.ts`, `src/core/entropy.ts`, `src/core/sha256.ts`, and `src/core/benchmark.ts`. |
| `components/Roadmap.tsx` | Hyped fake `v12.2.0 (Phase 2)`, nonexistent `Genomic Pre-training`, nonexistent `Smart Fallback Router (Zstd)`, and physically impossible `Target 25x` FASTA claim. | Critical (Misleading Docs/UI) | Replaced with `src/components/ComplexityLab.tsx`: live `O(n)` vs. `O(n²)` empirical chart, Pigeonhole/Shannon proof, honest trade-offs table, and real uses. |
| `components/SimulationCharts.tsx` | Plotted fake `Zstd (Sim)` bars and `E10 (Shadow)` bars via Recharts. | High | Replaced with lightweight custom accessible SVG charts in `BenchmarkDashboard.tsx`. |
| `components/TestChecklist.tsx` | Unused imports; hover-only action buttons (broken touch/keyboard a11y); `Failed` status fell through to pending buttons. | Medium | Replaced with interactive corpus selector strip and local raw-byte file upload (`≤2 MiB`). |
| `App.tsx` | Deprecated `Math.random().toString(36).substr`, `readAsText()` corrupting binary uploads, `algorithmicEnergy` labeled `pJ` (10¹² unit error!), missing `URL.revokeObjectURL`, unbounded 50 MB string-array Manacher (browser OOM), no ARIA tablist. | Critical (Correctness / OOM / A11y) | Replaced with accessible `src/App.tsx` (ARIA `tablist` + arrow-key nav), raw `Uint8Array` uploads (`≤2 MiB`), proper blob URL revocation, and zero fabricated metrics. |
| `.gitignore` | Basic Vite template. | Low | Hardened with `.env.*`, `*.tsbuildinfo`, `Thumbs.db`. |

---

## 2. Round 1 Transformation Highlights

1. **Exact `O(n)` Manacher Engine (`src/core/manacher.ts`):** Zero-expansion virtual sentinel indexing over raw `Uint8Array` bytes (and Unicode code points for trace playback), exact union coverage via `O(n)` difference array, brute-force oracle parity, and Watson–Crick DNA reverse-complement involution mode (`A↔T`, `C↔G`).
2. **Real Reversible `E10\x01` Binary Codec (`src/core/e10Codec.ts`):** Optimal `O(n)` 1D weighted interval scheduling DP selecting non-overlapping palindromic factors (`LITERAL`, `PAL_EVEN`, `PAL_ODD`, `RC_EVEN`, `RC_ODD`), bounded recursive folding (`0..8` passes, early stop on non-shrinkage), ULEB128 varints, strict fuzz-safe decoder bounds (`64 MiB` cap), and 32-byte pure-TS FIPS 180-4 SHA-256 trailer.
3. **Real Baseline Codecs (`src/core/competitors.ts`):** PackBits byte `RLE`, 32 KiB hash-chain `LZSS` (LZ77 variant), and native Web Streams `CompressionStream('gzip')` / `DecompressionStream('gzip')`. Zero fake fallbacks.
4. **Honest Live Benchmark Suite (`src/core/benchmark.ts`):** 6 deterministic seeded corpora demonstrating both E10's legitimate wins (`W + rev(W)` at `1.957×` vs Gzip `0.994×`; 4-fold recursive mirror at `12.962×` vs Gzip `6.978×`) and honest losses (DNA ASCII vs Gzip, English prose vs Gzip, telemetry vs RLE, uniform PRNG noise vs Shannon limit). Explicit per-codec framing transparency.
5. **Custom Handcrafted Visual Identity:** Offline obsidian laboratory CSS (`src/index.css`), custom `docs/assets/banner.svg` featuring an exact Watson–Crick 12-mer (`ACGAAT | ATTCGT`), custom `public/favicon.svg`, MIT `LICENSE`, and `.github/workflows/ci.yml` (`node-version: "24"`).

---

## 3. Critique 1 Findings & Fixes Applied in Round 2

### Caught During Core Unit Testing (Pre-UI)
- **Bug — Anti-reflexive DNA-RC Manacher Mirror Lemma violation:** `node --test` caught `dna trial 2` mismatching `O(n²)` brute force! Because Watson–Crick pairing is anti-reflexive (`A ≠ T`, `C ≠ G`), an odd character center `C` sits *unpaired*, so a mirrored span crossing `C` (`limit > i - C - 1`) cannot blindly inherit `P[2C - i]`.
  - **Fix:** Added an `O(1)` bridge-pair verification on `(bytes[C], bytes[2i - C])` whenever `isDnaRc && (C & 1) === 0 && limit > i - C - 1`. Preserves both exactness (`0` failures across 10,000+ random ACGT fuzz trials + 300 high-overlap binary `AT` trials) and strict `O(n)` worst-case time.
- **Science Catch — Finite-sample plug-in bias in `H₁`:** On 4,096 uniform random bytes, plug-in conditional entropy `Ĥ(Xₜ | Xₜ₋₁) ≈ 4.00` bits instead of true `8.00` bits due to `n ≪ 256²`.
  - **Fix:** Added `h1SampleSparse` flag (`n < 65536`) to `EntropyStats` and surfaced an explicit sparse-sample bias warning in `BenchmarkDashboard.tsx`.
- **Accounting Fix — Multi-pass stacked bar decomposition:** When `passesUsed >= 2`, `pass1` literals/headers could differ from final recursive payload.
  - **Fix:** Computed honest final-payload decomposition so the stacked bar always sums cleanly to `100%` of original bytes.

### Caught During Adversarial Multi-Persona Critique 1
1. **Domain PhD / UX — Misleading DNA-RC guard trace note (`src/core/manacher.ts`):** When `dna-rc` clamped `P[i]` at an unpaired center `C`, the trace step `note` still printed `Mirror bound held`. **Fixed:** Emits explicit bridge-pair passed/failed explanation.
2. **Security Auditor — CSV Formula Injection (`CWE-1236`) in `exportBenchmarksToCsv`:** User-uploaded filenames starting with `=`, `+`, `-`, `@`, `\t`, or `\r` could execute spreadsheet formulas. **Fixed:** Prefixes leading formula triggers with `'` for string cells (leaving numeric values untouched), plus unit test coverage.
3. **Security Auditor — Unbounded `encodeE10` input vs `uint32` header:** `encodeE10` lacked the symmetric `E10_MAX_DECODE_BYTES` guard checked by `decodeE10`. **Fixed:** Throws explicit `RangeError` above `64 MiB`.
4. **TypeScript Hygiene:** Removed unused `CAND_NONE` constant (`TS6133`) in `src/core/e10Codec.ts`.
5. **Accessibility — Clickable `<tr>` in `ManacherVisualizer.tsx`:** Mouse-only table rows blocked keyboard navigation. **Fixed:** Replaced with accessible `<button type="button">` controls with descriptive `aria-label`s.
6. **UX Polish — UTF-8 decoded preview in `CodecInspector.tsx`:** Replaced ASCII-dot stripping with real UTF-8 code-point slicing so emoji palindromes render accurately in the decoded verification line.
7. **Test Hardening:** Added 300-trial binary `AT` maximum-overlap DNA-RC fuzz test + `traceManacherText` DNA-RC parity test + CSV formula-injection test.

---

## 4. Verification Status

All final checks executed on **Windows / Node v24.22.1 / npm 11.19.1**:
- `npm run typecheck` (`tsc --noEmit` strict) — **0 errors**
- `npm run lint` (`eslint .` flat config) — **0 errors, 0 warnings**
- `npm test` (`node --test src/tests/*.test.ts`) — **17 / 17 pass, 0 fail**
- `npm run build` (`vite build`) — **clean offline production bundle (`dist/index.html` 0.76 kB / 0.47 kB gzip, CSS 12.33 kB / 3.19 kB gzip, JS 316.25 kB / 97.69 kB gzip)**
