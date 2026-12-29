import assert from 'node:assert/strict';
import test from 'node:test';
import {
  benchmarkCorpusSample,
  exportBenchmarksToCsv,
  exportBenchmarksToJson,
  runBenchmarkSuite,
} from '../core/benchmark.ts';
import { getCuratedCorpora } from '../core/corpora.ts';
import { utf8ToBytes } from '../core/entropy.ts';

test('Live benchmark suite runs honestly with zero NaN/Infinity and verified round-trips', async () => {
  const corpora = getCuratedCorpora();
  const results = await runBenchmarkSuite(corpora);
  assert.equal(results.length, 6);

  for (const r of results) {
    assert.ok(Number.isFinite(r.entropy.shannonH0));
    assert.ok(Number.isFinite(r.entropy.markovH1));
    assert.ok(r.entropy.shannonH0 >= 0 && r.entropy.shannonH0 <= 8);
    assert.ok(r.manacherExact.unionCoverageRatio >= 0 && r.manacherExact.unionCoverageRatio <= 1);
    assert.ok(r.manacherDnaRc.unionCoverageRatio >= 0 && r.manacherDnaRc.unionCoverageRatio <= 1);

    for (const c of r.codecs) {
      assert.equal(c.available, true, `${c.label} should be available`);
      assert.equal(c.roundTripVerified, true, `${r.corpusId} / ${c.label} round-trip failed`);
      assert.ok(c.ratio !== null && Number.isFinite(c.ratio), `ratio invalid for ${c.label}`);
      assert.ok(
        c.bitsPerByte !== null && Number.isFinite(c.bitsPerByte),
        `bitsPerByte invalid for ${c.label}`,
      );
      assert.ok(
        c.spaceSavingsPct !== null && Number.isFinite(c.spaceSavingsPct),
        `savings invalid for ${c.label}`,
      );
      assert.ok(Number.isFinite(c.encodeMs) && Number.isFinite(c.decodeMs));
    }
  }

  // Scientific honesty checks:
  const byId = (id: string) => results.find((r) => r.corpusId === id)!;
  const codec = (rId: string, cId: string) =>
    byId(rId).codecs.find((c) => c.codecId === cId)!;

  // 1. Mirrored high-entropy binary: E10 beats Gzip, LZSS, and RLE!
  assert.ok(codec('mirrored-high-entropy', 'e10').compressedBytes < codec('mirrored-high-entropy', 'gzip').compressedBytes);
  assert.ok(codec('mirrored-high-entropy', 'e10').ratio! > 1.9);
  assert.ok(codec('mirrored-high-entropy', 'gzip').ratio! < 1.05);

  // 2. Recursive 4-fold mirror: E10 achieves multi-pass > 8x compression!
  assert.ok(codec('recursive-mirror-4x', 'e10').ratio! > 8.0);

  // 3. DNA hairpins: E10-RC strictly beats standard E10 mirror mode!
  assert.ok(codec('dna-hairpins', 'e10-rc').compressedBytes < codec('dna-hairpins', 'e10').compressedBytes);

  // 4. English prose: Gzip & LZSS honestly beat E10!
  assert.ok(codec('english-prose', 'gzip').compressedBytes < codec('english-prose', 'e10').compressedBytes);
  assert.ok(codec('english-prose', 'lzss').compressedBytes < codec('english-prose', 'e10').compressedBytes);

  // 5. Telemetry plateaus: RLE & Gzip honestly beat E10!
  assert.ok(codec('sensor-telemetry', 'rle').compressedBytes < codec('sensor-telemetry', 'e10').compressedBytes);

  // 6. Random PRNG bytes: Shannon source coding theorem — every codec expands slightly (< 1.0x)!
  for (const c of byId('random-control').codecs) {
    assert.ok(c.ratio! < 1.0, `unexpected compression on uniform random bytes by ${c.label}: ${c.ratio}`);
  }

  // Export format checks
  const csv = exportBenchmarksToCsv(results);
  const csvLines = csv.trim().split('\n');
  assert.equal(csvLines.length, 1 + 6 * 5); // header + 6 corpora * 5 codecs

  const json = JSON.parse(exportBenchmarksToJson(results));
  assert.equal(json.schema, 'e10-palindromic-lab/benchmark-report@v2');
  assert.equal(json.results.length, 6);
});

test('CSV export neutralizes spreadsheet formula injection (CWE-1236) on user filenames', async () => {
  const malicious = await benchmarkCorpusSample({
    id: 'user-test',
    name: "=cmd|' /C calc'!A0.txt",
    category: 'User',
    description: 'Formula test',
    expectedWinnerNote: 'Test',
    bytes: utf8ToBytes('hello world'),
    isText: true,
  });
  const csv = exportBenchmarksToCsv([malicious]);
  const lines = csv.trim().split('\n');
  assert.ok(lines[1].includes("'=cmd|' /C calc'!A0.txt"), `expected escaped cell in: ${lines[1]}`);
});
