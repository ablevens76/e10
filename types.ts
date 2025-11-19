
export enum FileType {
  DNA = 'DNA',
  TEXT = 'Text',
  BINARY = 'Binary',
  LOG = 'Log',
  IMAGE = 'Image',
  AUDIO = 'Audio',
  MODEL = 'LLM Model'
}

export interface BenchmarkMetrics {
  algorithm: string;
  ratio: number;
  compressedSize: number;
  speedMbS: number;
  isSimulated: boolean;
}

export interface StructureAnalysis {
  totalSize: number;
  palindromeMetadataBytes: number; // Cost to store centers/lengths
  residueBytes: number; // Non-palindromic content
  structurePercentage: number; // % of file explained by palindromes
}

export interface CompressionResult {
  id: string;
  fileName: string;
  fileType: FileType;
  originalSize: number;
  entropy: number;
  palindromeDensity: number;
  processingTimeMs: number;
  algorithmUsed: 'E10-Palindrome' | 'Zstd-Fallback';
  
  // Energy Profile
  energyJoules: number; // Est. Algorithmic Energy
  theoreticalMinEnergyJ: number; // Landauer Limit (Physical Min)
  
  // Internal verification
  structureAnalysis: StructureAnalysis;
  
  timestamp: string;
  
  // Benchmarks for JSON Export
  e10: BenchmarkMetrics; // The result of the selected algorithm (Router choice)
  e10PalindromeForced?: BenchmarkMetrics; // The raw E10 result (Shadow Mode)
  
  sotaComparison: {
    gzip: BenchmarkMetrics;
    zstd: BenchmarkMetrics;
    lz4: BenchmarkMetrics;
  };
}

export interface TestFileDefinition {
  id: string;
  name: string;
  category: FileType;
  sizeLabel: string;
  targetSize: number;
  fileHandle?: File; 
  
  priority: 'High' | 'Medium' | 'Low' | 'User';
  status: 'Pending' | 'Running' | 'Passed' | 'Failed';
  description: string;
  resultId?: string;
}

export interface SystemStatus {
  feature: string;
  status: 'Implemented' | 'Simulation Only' | 'Not Implemented' | 'Planned (v2)';
  description: string;
  version: string;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR' | 'SYSTEM';
  message: string;
}
