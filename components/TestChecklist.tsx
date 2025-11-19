
import React from 'react';
import { TestFileDefinition, FileType } from '../types';
import { Play, FileText, CheckCircle, AlertCircle, FileCode, Trash2, Loader2 } from 'lucide-react';

interface Props {
  tests: TestFileDefinition[];
  onRunTest: (id: string) => void;
  onRemoveTest: (id: string) => void;
  onRunAll: () => void;
}

export const TestChecklist: React.FC<Props> = ({ tests, onRunTest, onRemoveTest, onRunAll }) => {
  
  const pendingCount = tests.filter(t => t.status === 'Pending').length;

  return (
    <div className="flex flex-col h-full bg-zinc-900 border border-zinc-800 rounded-lg overflow-hidden">
      {/* Header / Toolbar */}
      <div className="px-4 py-3 border-b border-zinc-800 bg-zinc-950/30 flex flex-col gap-2">
        <div className="flex justify-between items-center">
          <h3 className="text-xs font-bold text-zinc-300 flex items-center gap-2">
            <FileCode size={14}/> Test Queue
          </h3>
          <span className="text-[10px] px-2 py-0.5 bg-zinc-800 rounded-full text-zinc-400">
            {tests.length} Items
          </span>
        </div>
        <button 
          onClick={onRunAll}
          disabled={pendingCount === 0}
          className="w-full text-xs bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-white py-1.5 rounded transition-colors flex items-center justify-center gap-2"
        >
          <Play size={12} fill="currentColor" />
          Run All Pending ({pendingCount})
        </button>
      </div>
      
      {/* List */}
      <div className="divide-y divide-zinc-800 overflow-y-auto flex-1 custom-scrollbar">
        {tests.length === 0 && (
          <div className="p-6 text-center text-zinc-600 text-xs italic">
            Queue is empty. Add synthetic tests or upload files above.
          </div>
        )}
        
        {tests.map(test => (
          <div key={test.id} className="px-3 py-3 hover:bg-zinc-800/50 transition-colors group flex items-center justify-between">
            <div className="flex flex-col gap-0.5 max-w-[70%]">
              <div className="flex items-center gap-2">
                 <span className={`text-[10px] px-1 rounded border ${
                   test.category === FileType.DNA ? 'border-emerald-900 text-emerald-500 bg-emerald-900/20' : 
                   test.priority === 'User' ? 'border-blue-900 text-blue-400 bg-blue-900/20' :
                   'border-zinc-700 text-zinc-500 bg-zinc-800'
                 }`}>{test.category}</span>
                 <span className="text-sm font-medium text-zinc-300 truncate" title={test.name}>{test.name}</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                <span>{test.sizeLabel}</span>
                <span>•</span>
                <span className="truncate max-w-[100px]">{test.description}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {test.status === 'Passed' ? (
                <CheckCircle size={14} className="text-emerald-500" />
              ) : test.status === 'Running' ? (
                 <Loader2 size={14} className="text-amber-500 animate-spin" />
              ) : (
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    onClick={() => onRunTest(test.id)}
                    className="p-1.5 rounded bg-zinc-800 hover:bg-emerald-900 hover:text-emerald-400 text-zinc-400 transition-colors"
                    title="Run Single"
                  >
                    <Play size={12} />
                  </button>
                  {test.priority === 'User' && (
                    <button 
                      onClick={() => onRemoveTest(test.id)}
                      className="p-1.5 rounded bg-zinc-800 hover:bg-red-900 hover:text-red-400 text-zinc-400 transition-colors"
                      title="Remove"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
