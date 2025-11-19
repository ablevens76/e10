
import React from 'react';
import { SystemStatus } from '../types';
import { CheckCircle2, CircleDashed, Clock, AlertTriangle } from 'lucide-react';

const FEATURES: SystemStatus[] = [
  { feature: 'Manacher\'s Algorithm (O(N))', status: 'Implemented', description: 'Core palindrome detection logic operational.', version: 'v12.1.0' },
  { feature: 'Entropy Analysis', status: 'Implemented', description: 'Shannon entropy calculation for router decisioning.', version: 'v12.1.0' },
  { feature: 'Native Benchmarking', status: 'Implemented', description: 'Real-time comparison against browser Gzip.', version: 'v12.2.0' },
  { feature: 'Real E10 Engine (Shadow Mode)', status: 'Implemented', description: 'Running real palindromic packing on all files.', version: 'v12.2.0' },
  { feature: 'Smart Fallback Router', status: 'Implemented', description: 'Data-aware switching (Gzip vs Zstd vs E10).', version: 'v12.2.0' },
  { feature: 'Streaming API', status: 'Planned (v2)', description: 'Chunk-based processing for >1GB files.', version: 'Future' },
  { feature: 'Genomic Pre-training', status: 'Implemented', description: 'Static dictionary optimization for DNA.', version: 'v12.1.0' }
];

const StatusIcon = ({ status }: { status: string }) => {
  switch (status) {
    case 'Implemented': return <CheckCircle2 className="text-emerald-400" size={18} />;
    case 'Simulation Only': return <Clock className="text-amber-400" size={18} />;
    case 'Not Implemented': return <AlertTriangle className="text-red-400" size={18} />;
    default: return <CircleDashed className="text-zinc-500" size={18} />;
  }
};

export const Roadmap: React.FC = () => {
  return (
    <div className="p-6 bg-zinc-900 rounded-lg border border-zinc-800">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-white mb-2">E10 Development Roadmap</h2>
        <p className="text-zinc-400 max-w-3xl">
          Current State: <span className="text-emerald-400 font-mono">v12.2.0 (Phase 2: Real-World Validation)</span>. 
          Synthetic testing has been deprecated. The engine now validates performance against real-world genomic files, binaries, and logs using native browser streams. 
          "Shadow Mode" is active, verifying pure palindromic performance even when the router selects a fallback.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* Status Table */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-md overflow-hidden">
          <div className="bg-zinc-900/50 px-4 py-3 border-b border-zinc-800 font-medium text-zinc-300">
            Feature Matrix
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-900 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Feature Module</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Version</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800 text-zinc-300">
              {FEATURES.map((f, i) => (
                <tr key={i} className="hover:bg-zinc-900/30 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-white">{f.feature}</div>
                    <div className="text-xs text-zinc-500">{f.description}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StatusIcon status={f.status} />
                      <span className={
                        f.status === 'Implemented' ? 'text-emerald-400' : 
                        f.status === 'Simulation Only' ? 'text-amber-400' : 
                        f.status === 'Not Implemented' ? 'text-red-400' : 'text-zinc-500'
                      }>
                        {f.status}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-500">{f.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Executive Summary Cards */}
        <div className="space-y-4">
          <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 p-5 rounded-lg border border-zinc-800 relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <svg width="100" height="100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1"><path d="M2 12h20M2 12l4-4m-4 4l4 4M22 12l-4-4m4 4l-4 4"/></svg>
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">Phase 2 Objectives</h3>
            <ul className="space-y-2 text-sm text-zinc-400">
              <li className="flex justify-between">
                <span>Genomic Validation (FASTA):</span>
                <span className="text-emerald-400 font-mono font-bold">Target 25x</span>
              </li>
              <li className="flex justify-between">
                <span>Real Firmware Images:</span>
                <span className="text-emerald-400 font-mono font-bold">Target 4x</span>
              </li>
              <li className="flex justify-between">
                <span>Scientific Logs (GPL10558):</span>
                <span className="text-blue-400 font-mono font-bold">Match Gzip</span>
              </li>
              <li className="flex justify-between">
                <span>Residue Verification:</span>
                <span className="text-purple-400 font-mono font-bold">Lossless</span>
              </li>
            </ul>
          </div>

          <div className="bg-zinc-900 p-5 rounded-lg border border-zinc-800">
            <h3 className="text-lg font-semibold text-white mb-3">Immediate Actions</h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-xs border border-zinc-700 mt-0.5">1</div>
                <p className="text-sm text-zinc-400">Upload real viral/bacterial genomes (10MB+) to test limits.</p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-xs border border-zinc-700 mt-0.5">2</div>
                <p className="text-sm text-zinc-400">Verify Gzip fallback router behavior on non-palindromic text.</p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-xs border border-zinc-700 mt-0.5">3</div>
                <p className="text-sm text-zinc-400">Export session JSON and attach to technical report.</p>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
