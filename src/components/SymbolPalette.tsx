import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { CIRCUIT_SYMBOLS, SYMBOL_CATEGORIES } from '../data/symbols';
import { ComponentSymbolDef, SymbolCategory } from '../types/circuit';
import { SymbolPrimitives } from './SymbolRenderer';

interface SymbolPaletteProps {
  activeSymbolId: string | null;
  onSelectSymbol: (symbolId: string) => void;
  isDark: boolean;
}

export const SymbolPalette: React.FC<SymbolPaletteProps> = ({
  activeSymbolId,
  onSelectSymbol,
  isDark,
}) => {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const filteredByCategory = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups: Array<{ category: SymbolCategory; items: ComponentSymbolDef[] }> = [];

    for (const category of SYMBOL_CATEGORIES) {
      const items = CIRCUIT_SYMBOLS.filter((sym) => {
        if (sym.category !== category) return false;
        if (!q) return true;
        return (
          sym.name.toLowerCase().includes(q) ||
          sym.defaultPrefix.toLowerCase().includes(q) ||
          sym.keywords.some((kw) => kw.toLowerCase().includes(q))
        );
      });
      if (items.length > 0) {
        groups.push({ category, items });
      }
    }
    return groups;
  }, [query]);

  const toggleCategory = (cat: string) => {
    setCollapsed((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const renderThumbnail = (sym: ComponentSymbolDef) => {
    const pad = 12;
    const vx = sym.bounds.minX - pad;
    const vy = sym.bounds.minY - pad;
    const vw = sym.bounds.maxX - sym.bounds.minX + pad * 2;
    const vh = sym.bounds.maxY - sym.bounds.minY + pad * 2;

    return (
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        className="w-full h-11 overflow-visible pointer-events-none"
      >
        <SymbolPrimitives
          symbol={sym}
          strokeColor={isDark ? '#e2e8f0' : '#0f172a'}
          bgColor={isDark ? '#0f172a' : '#ffffff'}
        />
      </svg>
    );
  };

  return (
    <aside className="w-68 bg-slate-50 dark:bg-slate-900/95 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 select-none z-20">
      {/* Header + Search */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Component Library
          </h2>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {CIRCUIT_SYMBOLS.length} symbols
          </span>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search resistor, opamp, 555..."
            aria-label="Search component symbols"
            className="w-full h-8 pl-8 pr-7 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2">
        {filteredByCategory.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No symbols match "{query}".
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Reset filter
            </button>
          </div>
        ) : (
          filteredByCategory.map(({ category, items }) => {
            const isOpen = query.trim().length > 0 || !collapsed[category];
            return (
              <div key={category} className="border-b border-slate-200/70 dark:border-slate-800/80 pb-2 last:border-b-0">
                <button
                  type="button"
                  onClick={() => toggleCategory(category)}
                  className="w-full flex items-center justify-between py-1.5 px-1 text-left text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  <span className="truncate">{category}</span>
                  <span className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 shrink-0">
                    <span>{items.length}</span>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {isOpen && (
                  <div className="grid grid-cols-2 gap-1.5 mt-1">
                    {items.map((sym) => {
                      const isActive = activeSymbolId === sym.id;
                      return (
                        <button
                          key={sym.id}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/tracedraft-symbol', sym.id);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onClick={() => onSelectSymbol(sym.id)}
                          title={`Click or drag to place ${sym.name}`}
                          className={`group flex flex-col items-center justify-between p-2 rounded-md border text-center transition-all cursor-pointer ${
                            isActive
                              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 dark:border-blue-500 ring-1 ring-blue-600/20'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50/50 dark:hover:bg-slate-900'
                          }`}
                        >
                          {renderThumbnail(sym)}
                          <span
                            className={`mt-1.5 text-[11px] leading-tight font-medium line-clamp-2 w-full ${
                              isActive
                                ? 'text-blue-700 dark:text-blue-300'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {sym.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Hint */}
      <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        Click or drag a symbol onto the canvas. Press <kbd className="font-mono px-1 py-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-[10px]">R</kbd> to rotate.
      </div>
    </aside>
  );
};
