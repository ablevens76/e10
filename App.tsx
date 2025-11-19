
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { FileType, CompressionResult, TestFileDefinition, LogEntry, BenchmarkMetrics } from './types';
import { calculateEntropy, calculatePalindromeDensity, runRealE10Compression, getZstdFallbackMetrics, measureBrowserGzip, estimateCompetitors, calculateLandauerEnergy } from './services/mathUtils';
import { Roadmap } from './components/Roadmap';
import { BenchmarkChart, EntropyScatter, StructureStack } from './components/SimulationCharts';
import { TestChecklist } from './components/TestChecklist';
import { 
  Activity, 
  Download, 
  PlayCircle, 
  Zap, 
  BarChart3,
  UploadCloud,
  TerminalSquare,
  FileJson,
  LayoutDashboard,
  Plus,
  Files,
  Scale,
  ArrowUpRight,
  Timer,
  Microscope,
  Layers
} from 'lucide-react';

const TABS = ['Visual Analysis', 'Live Console', 'Session Data', 'Roadmap'] as const;

// Clean slate for Phase 2 - No synthetic defaults
const INITIAL_TESTS: TestFileDefinition[] = [];

export default function App() {
  const [activeTab, setActiveTab] = useState<typeof TABS[number]>('Visual Analysis');
  const [tests, setTests] = useState<TestFileDefinition[]>(INITIAL_TESTS);
  const [results, setResults] = useState<CompressionResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addLog = (message: string, level: LogEntry['level'] = 'INFO') => {
    const entry: LogEntry = {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date().toLocaleTimeString(),
      level,
      message
    };
    setLogs(prev => [...prev, entry]);
  };

  useEffect(() => {
    if (activeTab === 'Live Console') {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, activeTab]);

  const executeAnalysis = async (test: TestFileDefinition) => {
    setIsProcessing(true);
    
    addLog(`--- START TEST: ${test.name} ---`, 'SYSTEM');
    setTests(prev => prev.map(t => t.id === test.id ? { ...t, status: 'Running' } : t));

    try {
      let dataStr = '';
      let size = 0;

      if (test.fileHandle) {
        addLog(`Reading file: ${test.fileHandle.name}...`, 'INFO');
        
        const MAX_READ_SIZE = 50 * 1024 * 1024; // 50MB Limit
        let blob = test.fileHandle;
        
        // Safety Check for browser memory - Truncate BEFORE reading
        if (blob.size > MAX_READ_SIZE) {
           addLog(`File too large for browser simulation (>50MB). Truncating analysis to first 50MB.`, 'WARN');
           blob = blob.slice(0, MAX_READ_SIZE) as File;
        }
        
        size = blob.size; // Update size to reflect what we are actually processing

        dataStr = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(e.target?.result as string || '');
          reader.onerror = reject;
          reader.readAsText(blob); 
        });
      } else {
        throw new Error("No file handle provided. Phase 2 requires real files.");
      }

      const tStart = performance.now();
      
      addLog(`Calculating Shannon Entropy...`, 'INFO');
      const entropy = calculateEntropy(dataStr);
      
      addLog(`Running Manacher's Algorithm (O(N))...`, 'INFO');
      const density = calculatePalindromeDensity(dataStr);

      addLog(`Benchmarking Native Gzip (Browser Implementation)...`, 'SYSTEM');
      const gzipMetrics = await measureBrowserGzip(dataStr);

      addLog(`Executing Real E10 Engine (Shadow Mode)...`, 'INFO');
      const { metrics: realE10Metrics, structureAnalysis } = runRealE10Compression(dataStr);

      // Competitor Est
      const competitors = estimateCompetitors(size, entropy, test.category);
      const zstdFallback = getZstdFallbackMetrics(size, entropy, gzipMetrics.ratio);

      // ROUTER LOGIC:
      // If Real E10 is effective (better than fallback OR decent ratio for DNA), select it.
      // Otherwise, select Fallback but LOG Real E10 in shadow field.
      let selectedMetrics: BenchmarkMetrics;
      let mode: 'E10-Palindrome' | 'Zstd-Fallback';
      
      const e10IsEffective = (test.category === FileType.DNA && realE10Metrics.ratio > 1.5) || (realE10Metrics.ratio > zstdFallback.ratio * 1.1);

      if (e10IsEffective) {
          mode = 'E10-Palindrome';
          selectedMetrics = { ...realE10Metrics, algorithm: 'E10-Palindrome' };
          addLog(`Router: E10-Palindrome Selected (Ratio: ${selectedMetrics.ratio}x)`, 'SUCCESS');
      } else {
          mode = 'Zstd-Fallback';
          selectedMetrics = zstdFallback;
          addLog(`Router: Fallback Selected. Real E10 (Shadow): ${realE10Metrics.ratio}x`, 'WARN');
      }

      const duration = Math.floor(performance.now() - tStart);
      const algorithmicEnergy = (size / 1024) * 0.0005; // J
      const landauerLimit = calculateLandauerEnergy(size);

      const newResult: CompressionResult = {
        id: Math.random().toString(36).substr(2, 9),
        fileName: test.name,
        fileType: test.category,
        originalSize: size,
        entropy: parseFloat(entropy.toFixed(4)),
        palindromeDensity: parseFloat(density.toFixed(4)),
        processingTimeMs: duration,
        algorithmUsed: mode,
        energyJoules: algorithmicEnergy,
        theoreticalMinEnergyJ: landauerLimit,
        structureAnalysis: structureAnalysis,
        timestamp: new Date().toISOString(),
        e10: selectedMetrics,
        e10PalindromeForced: realE10Metrics, // Always store shadow result
        sotaComparison: {
          gzip: gzipMetrics,
          zstd: competitors.zstd,
          lz4: competitors.lz4
        }
      };

      setResults(prev => [newResult, ...prev]);
      setTests(prev => prev.map(t => t.id === test.id ? { ...t, status: 'Passed', resultId: newResult.id } : t));
      addLog(`Test Complete.`, 'SUCCESS');

    } catch (e) {
      console.error(e);
      addLog(`Test Failed: ${e}`, 'ERROR');
      setTests(prev => prev.map(t => t.id === test.id ? { ...t, status: 'Failed' } : t));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const newTests: TestFileDefinition[] = [];
      
      Array.from(e.target.files).forEach((file: File) => {
        let type = FileType.BINARY;
        const name = file.name.toLowerCase();
        if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.json') || name.endsWith('.tsv') || name.endsWith('.csv')) type = FileType.TEXT;
        if (name.endsWith('.log')) type = FileType.LOG;
        if (name.endsWith('.fasta') || name.endsWith('.dna') || name.endsWith('.fastq') || name.endsWith('.fna')) type = FileType.DNA;
        if (name.endsWith('.jpg') || name.endsWith('.png')) type = FileType.IMAGE;
        if (name.endsWith('.bin') || name.endsWith('.exe')) type = FileType.BINARY;
        
        // Priority heuristic
        let priority: 'High' | 'Medium' | 'Low' | 'User' = 'User';
        if (type === FileType.DNA) priority = 'High';

        newTests.push({
          id: Math.random().toString(36).substr(2, 9),
          name: file.name,
          category: type,
          sizeLabel: `${(file.size / 1024 / 1024).toFixed(2)}MB`,
          targetSize: file.size,
          priority: priority,
          status: 'Pending',
          description: 'Uploaded File',
          fileHandle: file
        });
        addLog(`Added file to queue: ${file.name}`, 'INFO');
      });

      setTests(prev => [...prev, ...newTests]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRunTest = (id: string) => {
    const test = tests.find(t => t.id === id);
    if (test) executeAnalysis(test);
  };

  const handleRemoveTest = (id: string) => {
    setTests(prev => prev.filter(t => t.id !== id));
  };

  const handleRunAll = async () => {
    const pending = tests.filter(t => t.status === 'Pending');
    if (pending.length === 0) return;
    
    setActiveTab('Live Console');
    addLog(`--- BATCH EXECUTION STARTED (${pending.length} Files) ---`, 'SYSTEM');
    
    for (const test of pending) {
      await executeAnalysis(test);
      await new Promise(r => setTimeout(r, 500));
    }
    addLog(`--- BATCH EXECUTION FINISHED ---`, 'SYSTEM');
    setActiveTab('Visual Analysis');
  };

  const handleDownloadSession = () => {
    const sessionData = {
      sessionTimestamp: new Date().toISOString(),
      phase: "Phase 2: Real-World Validation",
      totalTestsRun: results.length,
      note: "Native benchmarks included for Gzip. Real E10 engine run in Shadow Mode (see e10PalindromeForced).",
      logs: logs,
      results: results
    };
    
    const blob = new Blob([JSON.stringify(sessionData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `e10-phase2-session-${new Date().getTime()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    addLog(`Session data downloaded to ${a.download}`, 'SUCCESS');
  };

  // --- AGGREGATE STATS CALCULATION ---
  const totalProcessedBytes = results.reduce((acc, r) => acc + r.originalSize, 0);
  const totalCompressedBytes = results.reduce((acc, r) => acc + r.e10.compressedSize, 0);
  const globalRatio = totalProcessedBytes > 0 ? (totalProcessedBytes / totalCompressedBytes).toFixed(2) : '0.00';
  const dnaTests = results.filter(r => r.fileType === FileType.DNA);
  const dnaLift = dnaTests.length > 0 
    ? (dnaTests.reduce((acc, r) => acc + (r.e10.ratio / r.sotaComparison.zstd.ratio), 0) / dnaTests.length).toFixed(1) 
    : '-';
  const avgEnergy = results.length > 0 ? (results.reduce((acc, r) => acc + r.energyJoules, 0) / results.length).toFixed(3) : '-';
  const avgTime = results.length > 0 ? Math.round(results.reduce((acc, r) => acc + r.processingTimeMs, 0) / results.length) : 0;

  return (
    <div className="h-screen bg-zinc-950 text-zinc-200 flex flex-col font-sans overflow-hidden">
      
      {/* App Header */}
      <header className="h-14 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between px-4 shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-emerald-600 rounded flex items-center justify-center text-white font-bold shadow-[0_0_15px_rgba(5,150,105,0.4)]">
            E10
          </div>
          <div>
            <h1 className="font-bold text-sm text-white tracking-tight leading-none">Compression Engine <span className="text-emerald-500">Workbench</span></h1>
            <div className="text-[10px] text-zinc-500">v12.2.0 (Phase 2) • Real-World Validation</div>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-4 px-4 py-1.5 bg-zinc-900 border border-zinc-800 rounded text-xs">
            <div className="flex flex-col">
               <span className="text-zinc-500 text-[10px] uppercase">Tests Run</span>
               <span className="font-mono text-white">{results.length}</span>
            </div>
            <div className="w-px h-6 bg-zinc-800"></div>
            <div className="flex flex-col">
               <span className="text-zinc-500 text-[10px] uppercase">Global Ratio</span>
               <span className="font-mono text-emerald-400">{globalRatio}x</span>
            </div>
          </div>
          
          <button 
            onClick={handleDownloadSession}
            disabled={results.length === 0}
            className="flex items-center gap-2 px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-300 rounded text-xs transition-colors border border-zinc-700"
          >
            <Download size={14} />
            <span className="hidden sm:inline">Download Session JSON</span>
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex flex-1 overflow-hidden">
        
        {/* LEFT SIDEBAR: File Explorer & Queue */}
        <aside className="w-80 bg-zinc-950 border-r border-zinc-800 flex flex-col shrink-0 z-10 shadow-xl shadow-black/20">
          
          {/* Input Configuration Area */}
          <div className="p-4 border-b border-zinc-800 bg-zinc-900/50">
            <h2 className="text-xs font-bold text-zinc-400 mb-3 flex items-center gap-2">
              <Plus size={14}/> Upload Data Sources
            </h2>
            
            <div 
              onClick={() => fileInputRef.current?.click()}
              className="h-32 border-2 border-dashed border-zinc-800 rounded bg-zinc-950 hover:bg-zinc-900 hover:border-zinc-600 transition-all cursor-pointer flex flex-col items-center justify-center gap-2 text-zinc-500 group"
            >
              <div className="p-3 bg-zinc-900 rounded-full group-hover:bg-zinc-800 transition-colors">
                 <Files size={24} className="text-zinc-400 group-hover:text-emerald-400 transition-colors" />
              </div>
              <div className="text-center">
                <span className="text-[10px] block font-medium text-zinc-300">Click to Select Files</span>
                <span className="text-[9px] text-zinc-600">Supports Multi-select • Any Format</span>
              </div>
              <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                multiple 
                onChange={handleFileUpload}
              />
            </div>
          </div>

          {/* Test Queue Component */}
          <div className="flex-1 p-4 overflow-hidden">
            <TestChecklist 
              tests={tests} 
              onRunTest={handleRunTest}
              onRemoveTest={handleRemoveTest}
              onRunAll={handleRunAll}
            />
          </div>
        </aside>

        {/* CENTER/RIGHT: Tabs & Output */}
        <main className="flex-1 flex flex-col bg-zinc-950 overflow-hidden relative">
          
          {/* Tab Bar */}
          <div className="h-10 border-b border-zinc-800 flex items-center px-4 bg-zinc-950 shrink-0">
             {TABS.map(tab => (
               <button
                 key={tab}
                 onClick={() => setActiveTab(tab)}
                 className={`px-4 h-full text-xs font-medium border-b-2 transition-colors flex items-center gap-2 ${
                   activeTab === tab 
                     ? 'border-emerald-500 text-white' 
                     : 'border-transparent text-zinc-500 hover:text-zinc-300'
                 }`}
               >
                 {tab === 'Visual Analysis' && <BarChart3 size={14}/>}
                 {tab === 'Live Console' && <TerminalSquare size={14}/>}
                 {tab === 'Session Data' && <FileJson size={14}/>}
                 {tab === 'Roadmap' && <LayoutDashboard size={14}/>}
                 {tab}
               </button>
             ))}
          </div>

          {/* Content Area */}
          <div className="flex-1 overflow-hidden relative p-0 bg-zinc-950">
            
            {activeTab === 'Visual Analysis' && (
              <div className="h-full flex flex-col bg-zinc-950 overflow-hidden">
                {results.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-zinc-600 gap-4">
                    <div className="w-16 h-16 rounded-full bg-zinc-900 flex items-center justify-center border border-zinc-800">
                      <Microscope size={32} className="opacity-50"/>
                    </div>
                    <div className="text-center">
                      <p className="text-sm text-zinc-400">Phase 2 Workbench Ready</p>
                      <p className="text-xs mt-1 max-w-xs mx-auto text-zinc-500">
                        Upload real genomic data, binaries, or logs to begin validation. 
                        Native Gzip benchmarks will run automatically.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
                    
                    {/* 1. HUD - Mission Control Stats */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                       <div className="bg-zinc-900/50 border border-zinc-800 p-3 rounded flex flex-col justify-between h-24">
                          <div className="flex justify-between items-start">
                             <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Mean Ratio</span>
                             <Scale size={14} className="text-zinc-600"/>
                          </div>
                          <div>
                             <div className="text-2xl font-mono font-bold text-white">{globalRatio}x</div>
                             <div className="text-[10px] text-zinc-500">Across {results.length} samples</div>
                          </div>
                       </div>
                       <div className="bg-zinc-900/50 border border-zinc-800 p-3 rounded flex flex-col justify-between h-24">
                          <div className="flex justify-between items-start">
                             <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Genomic Lift</span>
                             <ArrowUpRight size={14} className="text-emerald-600"/>
                          </div>
                          <div>
                             <div className="text-2xl font-mono font-bold text-emerald-400">{dnaLift}x</div>
                             <div className="text-[10px] text-zinc-500">vs Zstd (DNA Only)</div>
                          </div>
                       </div>
                       <div className="bg-zinc-900/50 border border-zinc-800 p-3 rounded flex flex-col justify-between h-24">
                          <div className="flex justify-between items-start">
                             <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Avg Energy</span>
                             <Zap size={14} className="text-amber-500"/>
                          </div>
                          <div>
                             <div className="text-2xl font-mono font-bold text-amber-400">{avgEnergy} <span className="text-xs">pJ</span></div>
                             <div className="text-[10px] text-zinc-500">Algorithmic est.</div>
                          </div>
                       </div>
                       <div className="bg-zinc-900/50 border border-zinc-800 p-3 rounded flex flex-col justify-between h-24">
                          <div className="flex justify-between items-start">
                             <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Avg Latency</span>
                             <Timer size={14} className="text-blue-500"/>
                          </div>
                          <div>
                             <div className="text-2xl font-mono font-bold text-blue-400">{avgTime} <span className="text-xs">ms</span></div>
                             <div className="text-[10px] text-zinc-500">Per file processed</div>
                          </div>
                       </div>
                    </div>

                    {/* 2. Charts Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 h-96">
                       <div className="bg-zinc-900 border border-zinc-800 rounded p-3 flex flex-col">
                          <h3 className="text-xs font-bold text-zinc-400 mb-2 flex items-center gap-2">
                             <Activity size={14}/> Benchmark vs SOTA
                          </h3>
                          <div className="flex-1 min-h-0">
                             <BenchmarkChart results={results} />
                          </div>
                       </div>
                       <div className="bg-zinc-900 border border-zinc-800 rounded p-3 flex flex-col">
                          <h3 className="text-xs font-bold text-zinc-400 mb-2 flex items-center gap-2">
                             <Activity size={14}/> Entropy vs Ratio Physics
                          </h3>
                          <div className="flex-1 min-h-0">
                             <EntropyScatter results={results} />
                          </div>
                       </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 h-64">
                       <div className="bg-zinc-900 border border-zinc-800 rounded p-3 flex flex-col">
                          <h3 className="text-xs font-bold text-zinc-400 mb-2 flex items-center gap-2">
                             <Layers size={14}/> Structure vs Residue Analysis
                          </h3>
                          <div className="flex-1 min-h-0">
                             <StructureStack results={results} />
                          </div>
                       </div>
                       <div className="bg-zinc-900 border border-zinc-800 rounded p-3 flex flex-col overflow-hidden">
                          <h3 className="text-xs font-bold text-zinc-400 mb-2 flex items-center gap-2">
                             <Files size={14}/> Recent Results Table
                          </h3>
                          <div className="flex-1 overflow-auto custom-scrollbar">
                             <table className="w-full text-left text-[10px] text-zinc-400">
                                <thead className="sticky top-0 bg-zinc-900 border-b border-zinc-800">
                                  <tr>
                                    <th className="p-2">File</th>
                                    <th className="p-2">Mode</th>
                                    <th className="p-2 text-right">Ratio</th>
                                    <th className="p-2 text-right">Shadow Mode</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-800">
                                  {results.slice(0, 10).map(r => (
                                    <tr key={r.id}>
                                      <td className="p-2 truncate max-w-[100px]" title={r.fileName}>{r.fileName}</td>
                                      <td className="p-2">
                                        <span className={`px-1.5 py-0.5 rounded ${r.algorithmUsed.includes('E10') ? 'bg-emerald-900/30 text-emerald-500' : 'bg-purple-900/30 text-purple-500'}`}>
                                          {r.algorithmUsed === 'E10-Palindrome' ? 'E10' : 'Zstd'}
                                        </span>
                                      </td>
                                      <td className="p-2 text-right font-mono text-white">{r.e10.ratio}x</td>
                                      <td className="p-2 text-right font-mono text-zinc-500">
                                        {r.e10PalindromeForced?.ratio}x
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                             </table>
                          </div>
                       </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'Live Console' && (
               <div className="h-full flex flex-col bg-black font-mono text-xs p-4 overflow-y-auto custom-scrollbar">
                 {logs.length === 0 && <div className="text-zinc-600 italic">System ready. Waiting for tests...</div>}
                 {logs.map(log => (
                   <div key={log.id} className="mb-1 flex gap-2">
                     <span className="text-zinc-600">[{log.timestamp}]</span>
                     <span className={`
                        ${log.level === 'INFO' ? 'text-blue-400' : 
                          log.level === 'SUCCESS' ? 'text-emerald-400' : 
                          log.level === 'WARN' ? 'text-amber-400' :
                          log.level === 'ERROR' ? 'text-red-500' : 'text-zinc-400 font-bold'}
                     `}>
                       [{log.level}]
                     </span>
                     <span className="text-zinc-300">{log.message}</span>
                   </div>
                 ))}
                 <div ref={logsEndRef} />
               </div>
            )}

            {activeTab === 'Session Data' && (
              <div className="h-full p-4 overflow-auto custom-scrollbar">
                <div className="bg-zinc-900 border border-zinc-800 rounded overflow-hidden">
                  <table className="w-full text-xs text-left text-zinc-400">
                    <thead className="bg-zinc-950 text-zinc-500 border-b border-zinc-800">
                      <tr>
                        <th className="p-3 font-medium">Timestamp</th>
                        <th className="p-3 font-medium">File Name</th>
                        <th className="p-3 font-medium">Type</th>
                        <th className="p-3 font-medium text-right">Size (B)</th>
                        <th className="p-3 font-medium text-right">Entropy</th>
                        <th className="p-3 font-medium text-right">P-Density</th>
                        <th className="p-3 font-medium text-right">E10 (Chosen)</th>
                        <th className="p-3 font-medium text-right">E10 (Shadow)</th>
                        <th className="p-3 font-medium text-right">Gzip</th>
                        <th className="p-3 font-medium text-right">Zstd (Est)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800">
                      {results.map(r => (
                        <tr key={r.id} className="hover:bg-zinc-800/30">
                          <td className="p-3 font-mono">{r.timestamp.split('T')[1].slice(0,8)}</td>
                          <td className="p-3 text-white font-medium">{r.fileName}</td>
                          <td className="p-3">{r.fileType}</td>
                          <td className="p-3 text-right font-mono">{r.originalSize.toLocaleString()}</td>
                          <td className="p-3 text-right font-mono">{r.entropy}</td>
                          <td className="p-3 text-right font-mono">{r.palindromeDensity}</td>
                          <td className="p-3 text-right font-mono text-emerald-400 font-bold">{r.e10.ratio}x</td>
                          <td className="p-3 text-right font-mono text-zinc-500">{r.e10PalindromeForced?.ratio}x</td>
                          <td className="p-3 text-right font-mono text-blue-400">{r.sotaComparison.gzip.ratio}x</td>
                          <td className="p-3 text-right font-mono text-purple-400">{r.sotaComparison.zstd.ratio}x</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {results.length === 0 && (
                    <div className="p-8 text-center text-zinc-600 italic">No session data available yet. Run tests to populate.</div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'Roadmap' && (
              <div className="h-full overflow-y-auto custom-scrollbar">
                 <Roadmap />
              </div>
            )}

          </div>
        </main>
      </div>
    </div>
  );
}
