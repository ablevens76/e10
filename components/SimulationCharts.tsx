
import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ScatterChart,
  Scatter,
  ZAxis,
  ReferenceLine,
  Cell,
} from 'recharts';
import { CompressionResult, FileType } from '../types';

interface ChartProps {
  results: CompressionResult[];
}

// 1. BENCHMARK COMPARISON (Grouped Bar)
export const BenchmarkChart: React.FC<ChartProps> = ({ results }) => {
  const data = results.slice(0, 15).reverse().map(r => ({
    name: r.fileName.length > 8 ? r.fileName.substring(0, 8) + '..' : r.fileName,
    E10: r.e10.ratio,
    // Only show Forced bar if it's different from E10 (meaning fallback was used)
    E10Forced: r.algorithmUsed === 'Zstd-Fallback' ? r.e10PalindromeForced?.ratio : 0,
    Zstd: r.sotaComparison.zstd.ratio,
    Gzip: r.sotaComparison.gzip.ratio,
    full: r.fileName
  }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
        <XAxis dataKey="name" stroke="#71717a" fontSize={10} tickLine={false} />
        <YAxis stroke="#71717a" fontSize={10} tickLine={false} label={{ value: 'Ratio (x)', angle: -90, position: 'insideLeft', fill: '#71717a', fontSize: 10 }} />
        <Tooltip 
          cursor={{fill: '#27272a'}}
          contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', fontSize: '12px' }}
        />
        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
        <Bar dataKey="E10" fill="#10b981" radius={[2, 2, 0, 0]} name="E10 (Chosen)" barSize={8} />
        <Bar dataKey="E10Forced" fill="#064e3b" radius={[2, 2, 0, 0]} name="E10 (Shadow)" barSize={8} />
        <Bar dataKey="Zstd" fill="#a855f7" radius={[2, 2, 0, 0]} name="Zstd (Sim)" barSize={8} />
        <Bar dataKey="Gzip" fill="#3b82f6" radius={[2, 2, 0, 0]} name="Gzip (Native)" barSize={8} />
      </BarChart>
    </ResponsiveContainer>
  );
};

// 2. ENTROPY PHYSICS (Scatter Plot)
export const EntropyScatter: React.FC<ChartProps> = ({ results }) => {
  const data = results.map(r => ({
    x: r.entropy,
    y: r.e10.ratio,
    z: r.palindromeDensity, // Size of bubble
    type: r.fileType,
    name: r.fileName
  }));

  const COLORS: Record<string, string> = {
    [FileType.DNA]: '#10b981', // Emerald
    [FileType.TEXT]: '#3b82f6', // Blue
    [FileType.BINARY]: '#f59e0b', // Amber
    [FileType.LOG]: '#a855f7', // Purple
    [FileType.IMAGE]: '#ec4899', // Pink
  };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
        <XAxis type="number" dataKey="x" name="Entropy" unit=" bits" stroke="#71717a" fontSize={10} domain={[0, 8]} />
        <YAxis type="number" dataKey="y" name="Ratio" unit="x" stroke="#71717a" fontSize={10} />
        <ZAxis type="number" dataKey="z" range={[50, 400]} name="Density" />
        <Tooltip 
          cursor={{ strokeDasharray: '3 3' }} 
          contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', fontSize: '12px' }}
          itemStyle={{ color: '#e4e4e7' }}
        />
        <Legend wrapperStyle={{ fontSize: '11px' }} />
        <ReferenceLine x={2} stroke="#ef4444" strokeDasharray="3 3" label={{ value: "Low Entropy", fill: "#ef4444", fontSize: 10, position: 'insideTopRight' }} />
        <Scatter name="Files" data={data} shape="circle">
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={COLORS[entry.type] || '#fff'} />
          ))}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  );
};

// 3. STRUCTURE BREAKDOWN (Stacked Bar)
export const StructureStack: React.FC<ChartProps> = ({ results }) => {
  const data = results.slice(0, 20).reverse().map(r => ({
    name: r.fileName.length > 8 ? r.fileName.substring(0, 8) + '..' : r.fileName,
    Metadata: r.structureAnalysis.structurePercentage,
    Residue: 100 - r.structureAnalysis.structurePercentage,
    full: r.fileName
  }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#27272a" horizontal={false} />
        <XAxis type="number" stroke="#71717a" fontSize={10} tickLine={false} domain={[0, 100]} unit="%" />
        <YAxis dataKey="name" type="category" stroke="#71717a" fontSize={10} tickLine={false} width={60} />
        <Tooltip 
          contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', fontSize: '12px' }}
        />
        <Legend wrapperStyle={{ fontSize: '11px' }} />
        <Bar dataKey="Metadata" stackId="a" fill="#10b981" name="Palindrome Structure" />
        <Bar dataKey="Residue" stackId="a" fill="#3f3f46" name="Residue (Raw)" />
      </BarChart>
    </ResponsiveContainer>
  );
};
