import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FilePlus2,
  FolderOpen,
  Moon,
  Redo2,
  Save,
  Sun,
  Undo2,
} from 'lucide-react';
import { SCHEMATIC_TEMPLATES, SchematicTemplate } from '../data/templates';

interface TopBarProps {
  title: string;
  onTitleChange: (title: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectTemplate: (template: SchematicTemplate) => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => void;
  onOpenExportModal: () => void;
  isDark: boolean;
  onToggleDark: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  title,
  onTitleChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectTemplate,
  onExportJSON,
  onImportJSON,
  onOpenExportModal,
  isDark,
  onToggleDark,
}) => {
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-12 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-6 shrink-0 z-30">
      {/* Zone 1: Brand + Document Title */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          OhmStudio
        </span>
        <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0" aria-hidden="true" />
        <input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          aria-label="Schematic document title"
          className="text-sm font-medium text-slate-700 dark:text-slate-200 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 dark:focus:border-blue-500 focus:bg-slate-50 dark:focus:bg-slate-800 rounded px-2 py-1 outline-none transition-colors w-48 sm:w-64 truncate"
          placeholder="Untitled Circuit"
        />
      </div>

      {/* Zone 2: Workspace Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="h-8 px-2.5 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="h-8 px-2.5 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setTemplatesOpen((v) => !v)}
            className="h-8 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Templates</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {templatesOpen && (
            <div className="absolute left-0 mt-1.5 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1.5 z-50">
              <div className="px-3 py-1.5 text-xs font-medium text-slate-400 border-b border-slate-100 dark:border-slate-800">
                Load Schematic Template
              </div>
              {SCHEMATIC_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onSelectTemplate(tpl);
                    setTemplatesOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex flex-col gap-0.5"
                >
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {tpl.name}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {tpl.description}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportJSON(file);
              e.target.value = '';
            }
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Open schematic (.json)"
          className="h-8 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md hidden md:flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
          <span>Open</span>
        </button>

        <button
          type="button"
          onClick={onExportJSON}
          title="Save project file (.json)"
          className="h-8 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md hidden md:flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Save className="w-3.5 h-3.5 text-slate-500" />
          <span>Save</span>
        </button>
      </div>

      {/* Zone 3: Theme Toggle + Primary Export CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleDark}
          title={isDark ? 'Switch to Paper Light mode' : 'Switch to Blueprint Dark mode'}
          aria-label="Toggle color theme"
          className="h-8 w-8 flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenExportModal}
          className="h-8 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export SVG / PNG</span>
        </button>
      </div>
    </header>
  );
};
