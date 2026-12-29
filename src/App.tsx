import React, { useRef, useState } from 'react';
import { BarChart3, Binary, BookOpen, ScanLine, ShieldCheck, WifiOff } from 'lucide-react';
import { BenchmarkDashboard } from './components/BenchmarkDashboard.tsx';
import { CodecInspector } from './components/CodecInspector.tsx';
import { ComplexityLab } from './components/ComplexityLab.tsx';
import { ManacherVisualizer } from './components/ManacherVisualizer.tsx';

type TabId = 'benchmarks' | 'manacher' | 'codec' | 'complexity';

interface TabDef {
  id: TabId;
  label: string;
  icon: React.ReactNode;
}

const TABS: TabDef[] = [
  { id: 'benchmarks', label: 'Live Benchmarks', icon: <BarChart3 size={15} /> },
  { id: 'manacher', label: 'Manacher Visualizer', icon: <ScanLine size={15} /> },
  { id: 'codec', label: 'E10 Codec Inspector', icon: <Binary size={15} /> },
  { id: 'complexity', label: 'Complexity & Trade-Offs', icon: <BookOpen size={15} /> },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('benchmarks');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setActiveTab(TABS[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            E10
          </div>
          <div>
            <h1 className="brand-title">
              E10 <span>Palindromic Lab</span>
            </h1>
            <div className="brand-sub">
              O(n) Manacher · Reversible Fold Codec · Real RLE / LZSS / Gzip
            </div>
          </div>
        </div>
        <div className="header-pills">
          <span className="pill pill-emerald">
            <ShieldCheck size={12} />
            SHA-256 Verified
          </span>
          <span className="pill pill-cyan">
            <WifiOff size={12} />
            100% Offline
          </span>
          <span className="pill">v2.0.0</span>
        </div>
      </header>

      <nav className="tab-bar" role="tablist" aria-label="Lab modules">
        {TABS.map((tab, idx) => (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            className="tab-btn"
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="workspace">
        <div
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
        >
          {activeTab === 'benchmarks' && <BenchmarkDashboard />}
          {activeTab === 'manacher' && <ManacherVisualizer />}
          {activeTab === 'codec' && <CodecInspector />}
          {activeTab === 'complexity' && <ComplexityLab />}
        </div>
      </main>

      <footer className="app-footer">
        <span>
          <strong>E10 Palindromic Structure &amp; Compression Lab</strong> · Zero fake estimates, zero
          external API keys, runs entirely in your browser.
        </span>
        <span>
          Built by <strong>Aaron Blevens (ablevens76)</strong> · MIT License
        </span>
      </footer>
    </div>
  );
}
