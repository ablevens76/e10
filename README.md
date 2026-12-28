<div align="center">
  <img src="./docs/assets/banner.svg" alt="E10 Palindromic Structure & Lossless Compression Lab" width="100%" />

  <p>
    <a href="./.github/workflows/ci.yml"><img src="https://img.shields.io/badge/CI-Node%2024%20%7C%20TypeScript%20%7C%20ESLint-10b981?style=flat-square" alt="CI Status" /></a>
    <img src="https://img.shields.io/badge/offline-100%25%20local-38bdf8?style=flat-square" alt="100% Local Offline" />
    <img src="https://img.shields.io/badge/integrity-SHA--256%20verified-a78bfa?style=flat-square" alt="SHA-256 Verified" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-f59e0b?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <strong>A scientifically honest Palindromic Structure &amp; Lossless Compression Lab.</strong><br/>
    Exact <code>O(n)</code> Manacher visualizer · Reversible <code>E10\x01</code> palindromic-factor codec · Live RLE / LZSS / native Gzip benchmarks.
  </p>
</div>

---

## Why This Exists

The original prototype shipped as a Google AI Studio shell promising palindromic compression with fabricated Zstd/LZ4 heuristics, hardcoded energy constants with a 10¹² unit error, a non-reversible "4 bytes per palindrome" math shortcut that violated Shannon's Source Coding Theorem, CDN import maps, and an unused `GEMINI_API_KEY` hook.

**E10 v2.0.0 rebuilds it from first principles as a real, local, mathematically honest CS instrument:**

- **Exact `O(n)` Manacher Engine ([`src/core/manacher.ts`](./src/core/manacher.ts))** — Operates directly on `Uint8Array` bytes (and Unicode code points for visualization) with virtual sentinel indexing, step-by-step trace playback (`C`, `R`, `2C − i`, live comparisons vs. `O(n²)` brute force), and exact **Watson–Crick DNA reverse-complement involution** support (`A↔T`, `C↔G` with unpaired odd loop spacers).
- **Provably Lossless `E10\x01` Binary Codec ([`src/core/e10Codec.ts`](./src/core/e10Codec.ts))** — Optimal `O(n)` 1D weighted interval scheduling DP selecting non-overlapping palindromic factors (`PAL_EVEN`, `PAL_ODD`, `RC_EVEN`, `RC_ODD`, `LITERAL`), optional bounded recursive folding (1–8 passes), ULEB128 varint lengths, strict fuzz-safe decoder bounds, and a **32-byte FIPS 180-4 SHA-256 integrity trailer**.
- **Zero-Fake Live Benchmark Suite ([`src/core/benchmark.ts`](./src/core/benchmark.ts))** — Compares real `E10`, real `E10-RC`, real pure-TS PackBits `RLE`, real pure-TS 32 KiB hash-chain `LZSS`, and real native `CompressionStream('gzip')` across 6 deterministic corpora (plus drag-in local files up to 2 MiB as raw bytes). Every single codec run decodes and verifies byte-exact SHA-256 parity.
- **Honest Complexity & Trade-Offs Lab ([`src/components/ComplexityLab.tsx`](./src/components/ComplexityLab.tsx))** — Replaces roadmap hype with a live in-browser `O(n)` vs. `O(n²)` comparison-scaling plot, the Pigeonhole/Shannon proof explaining why single-axis reflection halves length instead of erasing entropy, and an explicit framing-overhead comparison table.

---

## Architecture

```mermaid
flowchart LR
  Input["Input Bytes (Curated Corpus or Local File)"] --> Entropy["Entropy Engine (H0, plug-in H1)"]
  Input --> Manacher["O(n) Manacher (Exact & DNA-RC)"]
  Input --> Codecs["Lossless Codecs"]

  subgraph Codecs["Verified Lossless Codecs (SHA-256 Round-Trip)"]
    E10["E10 Fold Codec (1–8 passes, DP)"]
    E10RC["E10-RC (Watson-Crick DNA)"]
    RLE["RLE (PackBits)"]
    LZSS["LZSS (32 KiB Hash-Chain)"]
    Gzip["Native Gzip (Web Streams)"]
  end

  Manacher --> E10
  Manacher --> E10RC
  Manacher --> Viz["Interactive Step Visualizer"]
  Codecs --> Bench["Benchmark Dashboard & SVG Charts"]
  Entropy --> Bench
  E10 --> Inspector["Wire Hex & Tamper Inspector"]
  Bench --> Export["CSV / JSON Report Export"]
```

---

## Real Measured Results (Node 24, Curated Corpora)

Every ratio below is measured live against full wire bytes (including framing — `42 B` for E10's header + SHA-256 trailer, `18 B` for Gzip's RFC 1952 header + CRC32, `8 B` for LZSS, `0 B` for raw PackBits RLE):

| Corpus | Size | H₀ (b/B) | E10 Fold | E10-RC (DNA) | RLE | LZSS | Gzip (Native) | Honest Takeaway |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Mirrored High-Entropy Binary** (`W + rev(W)`) | 4,096 B | 7.91 | **1.957×** | **1.957×** | 0.992× | 0.887× | 0.994× | **E10 wins** — LZ77/Gzip cannot match reversed bytes |
| **Recursive 4-Fold Mirror Signal** | 4,096 B | 7.17 | **12.962×** | **12.962×** | 0.992× | 6.522× | 6.978× | **E10 wins ~1.9× over Gzip** via 4 recursive fold passes |
| **DNA Restriction & Hairpins** | 3,714 B | 2.00 | 0.989× | 1.073× | 1.020× | 1.614× | **3.005×** | **Gzip wins** (ASCII ACGT packs tightly); E10-RC beats E10 & RLE (26 DNA-RC folds) |
| **English Technical Prose** | 4,620 B | 4.29 | 0.991× | 0.991× | 0.992× | 5.804× | **9.487×** | **Gzip dominates** — natural text lacks long palindromes |
| **Run-Length Telemetry** | 4,720 B | 2.71 | 3.743× | 3.743× | **19.749×** | 11.830× | 16.276× | **RLE dominates** constant plateaus |
| **Random PRNG Bytes (Control)** | 4,096 B | 7.95 | 0.990× | 0.990× | 0.992× | 0.887× | 0.994× | **Shannon limit** — every lossless codec expands |

---

## Scientific Notes

1. **Why palindromes halve — not erase — entropy:** Over a 256-symbol alphabet there are `256^k` distinct even palindromes of length `2k`. Encoding one uniquely requires at least `k` bytes (the stored left half `w`) plus token framing. Any scheme claiming `O(1)` bytes per arbitrary palindrome violates the Pigeonhole Principle.
2. **Involution-generalized Manacher for DNA:** Watson–Crick complementation (`A↔T`, `C↔G`, case-preserving) is an *anti-reflexive* involution (`A ≠ T`, `C ≠ G`). When Manacher's rightmost center `C` is an odd character index, `C` is unpaired, so a mirrored span crossing `C` must verify the single pair touching `C` before inheriting the mirror radius. Our implementation preserves both exact `O(n²)` parity (verified across 10,000+ fuzz trials) and linear worst-case time.
3. **Finite-sample bias in plug-in `H₁`:** For small corpora (`n < 65,536`), the plug-in conditional entropy estimator `Ĥ(Xₜ | Xₜ₋₁)` exhibits strong downward bias (on 4,096 uniform random bytes, each prefix occurs ~16×, yielding `Ĥ₁ ≈ 4.00` bits instead of the true `8.00`). The UI automatically flags sparse samples.

---

## Hidden High-Leverage Uses

- **Bioinformatics Inverted-Repeat Screening** — Linear-time detection of EcoRI/BamHI/HindIII restriction sites, CRISPR repeats, and stem-loop hairpins with arbitrary loop spacers.
- **Signal Symmetry Diagnostics** — Detecting time-reversal mirrors and nested reflection axes in quantized sensor waveforms before choosing a transform coder.
- **Tamper-Evident Codec Teaching Blueprint** — Inspectable `E10\x01` container format combining ULEB128 varints, strict bounds checking, and pure-TS FIPS 180-4 SHA-256 verification with live bit-flip tamper testing.
- **Information-Theory Classroom Counterexample** — Live demonstration of both DEFLATE's blindness to reversed mirrors (`W + rev(W)`) and Shannon's incompressibility theorem (`random-control`).

---

## Quickstart

**Prerequisites:** Node.js 24+ (native TypeScript test runner & `CompressionStream`). Zero API keys required.

```bash
npm install
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript check (tsc --noEmit)
npm run lint        # ESLint flat config (React hooks + TS)
npm test            # Node 24 native test runner (src/tests/*.test.ts)
npm run build       # Production Vite bundle (100% offline, relative base)
```

---

## E10 Wire Format (`E10\x01`)

| Field | Size | Description |
| :--- | :--- | :--- |
| Magic | 4 B | ASCII `E10` + version byte `0x01` (`45 31 30 01`) |
| Flags | 1 B | Bit `0` (`0x01`) enables `RC_EVEN`/`RC_ODD` DNA tokens; bits `1–7` reserved (`0`) |
| Passes | 1 B | Number of recursive folding passes (`0..8`; `0` = raw payload) |
| Original Length | 4 B | Uncompressed byte length (unsigned 32-bit big-endian; decoder cap `64 MiB`) |
| Payload | var | ULEB128-framed token stream (`0x01 LIT`, `0x02 PAL_EVEN`, `0x03 PAL_ODD`, `0x04 RC_EVEN`, `0x05 RC_ODD`) |
| Trailer | 32 B | FIPS 180-4 SHA-256 digest of the original uncompressed bytes |

---

## License & Credits

MIT License — Copyright (c) 2026 **Aaron Blevens ([`ablevens76`](https://github.com/ablevens76))**.
Upgraded and hardened with **Google Antigravity**.
