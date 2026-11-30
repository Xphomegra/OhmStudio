import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileImage, X } from 'lucide-react';
import { BackgroundPattern, ExportOptions, SchematicDocument } from '../types/circuit';
import {
  exportAsPNG,
  exportAsSVG,
  generateSchematicSVG,
} from '../utils/exportSchematic';

interface ExportModalProps {
  doc: SchematicDocument;
  isOpen: boolean;
  initialDark: boolean;
  initialBackgroundPattern: BackgroundPattern;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  doc,
  isOpen,
  initialDark,
  initialBackgroundPattern,
  onClose,
}) => {
  const [options, setOptions] = useState<ExportOptions>({
    format: 'svg',
    theme: initialDark ? 'dark' : 'light',
    includeBackground: true,
    backgroundPattern: initialBackgroundPattern,
    scale: 2,
    padding: 40,
    includeTitleBlock: true,
    includePinDots: false,
  });
  const [isExporting, setIsExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const preview = useMemo(() => {
    return generateSchematicSVG(doc, options);
  }, [doc, options]);

  if (!isOpen) return null;

  const outputWidth =
    options.format === 'png' ? Math.round(preview.width * options.scale) : preview.width;
  const outputHeight =
    options.format === 'png' ? Math.round(preview.height * options.scale) : preview.height;

  const handleDownload = async () => {
    setErrorMsg(null);
    if (options.format === 'svg') {
      exportAsSVG(doc, options);
      return;
    }
    try {
      setIsExporting(true);
      await exportAsPNG(doc, options);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(preview.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Clipboard access denied');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Export Circuit Diagram
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {doc.meta.title || 'Untitled Circuit'} · Output{' '}
              <span className="font-mono text-slate-700 dark:text-slate-200">
                {outputWidth} × {outputHeight} px
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="w-8 h-8 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* Preview Stage */}
          <div className="md:col-span-7 p-5 bg-slate-100 dark:bg-slate-950 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex items-center justify-center min-h-[280px] overflow-hidden">
            <div
              className="w-full h-full max-h-[380px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 p-3 overflow-hidden"
              style={
                !options.includeBackground
                  ? {
                      backgroundImage:
                        'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                      backgroundColor: options.theme === 'dark' ? '#1e293b' : '#f8fafc',
                    }
                  : {
                      backgroundColor: options.theme === 'dark' ? '#0b1120' : '#ffffff',
                    }
              }
            >
              <div
                className="w-full h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-[340px] [&>svg]:w-auto [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: preview.svg }}
              />
            </div>
          </div>

          {/* Controls */}
          <div className="md:col-span-5 p-5 space-y-4 overflow-y-auto">
            {/* Format */}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Format
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, format: 'svg' }))}
                  className={`h-9 px-3 text-xs font-medium rounded-md border flex items-center justify-center gap-2 transition-colors ${
                    options.format === 'svg'
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                      : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <FileCode2 className="w-4 h-4" />
                  <span>Vector SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, format: 'png' }))}
                  className={`h-9 px-3 text-xs font-medium rounded-md border flex items-center justify-center gap-2 transition-colors ${
                    options.format === 'png'
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                      : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <FileImage className="w-4 h-4" />
                  <span>Raster PNG</span>
                </button>
              </div>
            </div>

            {/* Background Mode Toggle */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Background
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {options.includeBackground ? 'Solid + pattern' : 'Transparent'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, includeBackground: true }))}
                  className={`py-1.5 text-xs font-medium rounded transition-colors ${
                    options.includeBackground
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Include Background
                </button>
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, includeBackground: false }))}
                  className={`py-1.5 text-xs font-medium rounded transition-colors ${
                    !options.includeBackground
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Transparent
                </button>
              </div>
            </div>

            {/* Background Pattern (when background is included) */}
            {options.includeBackground && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Background Pattern
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(
                    [
                      { id: 'blank', label: 'Blank' },
                      { id: 'dots', label: 'Dots' },
                      { id: 'grid', label: 'Solid Grid' },
                    ] as const
                  ).map((pat) => (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() =>
                        setOptions((o) => ({ ...o, backgroundPattern: pat.id }))
                      }
                      className={`py-1.5 text-xs font-medium rounded transition-colors ${
                        options.backgroundPattern === pat.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Theme / Ink Polarity */}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {options.includeBackground ? 'Color Theme' : 'Foreground Ink'}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, theme: 'light' }))}
                  className={`py-1.5 text-xs font-medium rounded transition-colors ${
                    options.theme === 'light'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {options.includeBackground ? 'Paper Light' : 'Dark Ink'}
                </button>
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, theme: 'dark' }))}
                  className={`py-1.5 text-xs font-medium rounded transition-colors ${
                    options.theme === 'dark'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {options.includeBackground ? 'Blueprint Dark' : 'Light Ink'}
                </button>
              </div>
            </div>

            {/* PNG Scale */}
            {options.format === 'png' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  PNG Resolution Scale
                </label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {([1, 2, 3, 4] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setOptions((o) => ({ ...o, scale: s }))}
                      className={`py-1.5 text-xs font-mono font-medium rounded transition-colors ${
                        options.scale === s
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Padding */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Margin Padding
                </label>
                <span className="text-xs font-mono text-slate-500">{options.padding}px</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={20}
                value={options.padding}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, padding: Number(e.target.value) }))
                }
                className="w-full accent-blue-600"
              />
            </div>

            {/* Toggles */}
            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Include Engineering Title Block</span>
                <input
                  type="checkbox"
                  checked={options.includeTitleBlock}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, includeTitleBlock: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Show Pin Terminal Markers</span>
                <input
                  type="checkbox"
                  checked={options.includePinDots}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, includePinDots: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCopySvg}
            className="h-9 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md flex items-center gap-1.5 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>SVG Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy SVG Markup</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-md transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={isExporting}
              className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {isExporting
                  ? 'Rendering PNG...'
                  : `Download ${options.format.toUpperCase()}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
