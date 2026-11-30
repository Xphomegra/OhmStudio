import React, { useMemo, useState } from 'react';
import {
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { SYMBOL_MAP } from '../data/symbols';
import {
  BackgroundPattern,
  PlacedComponent,
  RotationAngle,
  SchematicDocument,
  SelectionItem,
  TextAnnotation,
  Wire,
} from '../types/circuit';
import { computeJunctionDots, getComponentWorldPins } from '../utils/geometry';

interface PropertiesPanelProps {
  doc: SchematicDocument;
  selection: SelectionItem[];
  backgroundPattern: BackgroundPattern;
  onBackgroundPatternChange: (pattern: BackgroundPattern) => void;
  onUpdateMeta: (patch: Partial<SchematicDocument['meta']>) => void;
  onUpdateComponent: (id: string, patch: Partial<PlacedComponent>) => void;
  onUpdateWire: (id: string, patch: Partial<Wire>) => void;
  onUpdateAnnotation: (id: string, patch: Partial<TextAnnotation>) => void;
  onRotateSelected: (delta: 90 | -90) => void;
  onFlipSelected: (axis: 'x' | 'y') => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSelectSingle: (item: SelectionItem) => void;
}

const WIRE_COLORS = [
  { id: 'default', label: 'Ink', hex: null },
  { id: '#dc2626', label: 'Power', hex: '#dc2626' },
  { id: '#2563eb', label: 'Signal', hex: '#2563eb' },
  { id: '#059669', label: 'Return', hex: '#059669' },
  { id: '#d97706', label: 'Clock', hex: '#d97706' },
];

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  doc,
  selection,
  backgroundPattern,
  onBackgroundPatternChange,
  onUpdateMeta,
  onUpdateComponent,
  onUpdateWire,
  onUpdateAnnotation,
  onRotateSelected,
  onFlipSelected,
  onDuplicateSelected,
  onDeleteSelected,
  onSelectSingle,
}) => {
  const [tab, setTab] = useState<'inspector' | 'bom'>('inspector');
  const [copiedBom, setCopiedBom] = useState(false);

  const single = selection.length === 1 ? selection[0] : null;
  const selectedComponent =
    single?.kind === 'component'
      ? doc.components.find((c) => c.id === single.id) ?? null
      : null;
  const selectedWire =
    single?.kind === 'wire'
      ? doc.wires.find((w) => w.id === single.id) ?? null
      : null;
  const selectedAnnotation =
    single?.kind === 'annotation'
      ? doc.annotations.find((a) => a.id === single.id) ?? null
      : null;

  const junctionCount = useMemo(() => computeJunctionDots(doc.wires).length, [doc.wires]);

  const sortedBom = useMemo(() => {
    return [...doc.components].sort((a, b) =>
      a.reference.localeCompare(b.reference, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [doc.components]);

  const handleCopyBomCsv = async () => {
    const rows = ['Reference,Component,Value'];
    for (const c of sortedBom) {
      const symName = SYMBOL_MAP[c.symbolId]?.name ?? c.symbolId;
      rows.push(`"${c.reference}","${symName}","${c.value}"`);
    }
    try {
      await navigator.clipboard.writeText(rows.join('\n'));
      setCopiedBom(true);
      setTimeout(() => setCopiedBom(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <aside className="w-68 bg-slate-50 dark:bg-slate-900/95 border-l border-slate-200 dark:border-slate-800 flex flex-col shrink-0 z-20">
      {/* Segmented Switcher */}
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setTab('inspector')}
            className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'inspector'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Inspector
          </button>
          <button
            type="button"
            onClick={() => setTab('bom')}
            className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'bom'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Parts List ({doc.components.length})
          </button>
        </div>
      </div>

      {tab === 'bom' ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Bill of Materials
            </span>
            <button
              type="button"
              onClick={handleCopyBomCsv}
              disabled={sortedBom.length === 0}
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40"
            >
              {copiedBom ? 'Copied CSV' : 'Copy CSV'}
            </button>
          </div>
          {sortedBom.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Place components on the canvas to populate the Bill of Materials.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/90 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-1.5 px-3">Ref</th>
                    <th className="py-1.5 px-2">Type</th>
                    <th className="py-1.5 px-3 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                  {sortedBom.map((comp) => {
                    const sym = SYMBOL_MAP[comp.symbolId];
                    const isSelected = selection.some(
                      (s) => s.kind === 'component' && s.id === comp.id
                    );
                    return (
                      <tr
                        key={comp.id}
                        onClick={() => onSelectSingle({ kind: 'component', id: comp.id })}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-white dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-1.5 px-3 font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {comp.reference}
                        </td>
                        <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300 truncate max-w-[92px]">
                          {sym?.name ?? comp.symbolId}
                        </td>
                        <td className="py-1.5 px-3 font-mono text-right text-slate-600 dark:text-slate-300 truncate max-w-[78px]">
                          {comp.value || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
          {/* MULTI-SELECTION */}
          {selection.length > 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Multiple Items Selected
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {selection.length} objects
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onRotateSelected(90)}
                  className="h-8 px-2.5 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate 90°</span>
                </button>
                <button
                  type="button"
                  onClick={onDuplicateSelected}
                  className="h-8 px-2.5 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onDeleteSelected}
                className="w-full h-8 px-3 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-950/60 rounded-md flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selection</span>
              </button>
            </div>
          )}

          {/* SINGLE COMPONENT */}
          {selectedComponent && (() => {
            const sym = SYMBOL_MAP[selectedComponent.symbolId];
            const worldPins = getComponentWorldPins(selectedComponent);
            return (
              <div className="space-y-4">
                <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sym?.name ?? selectedComponent.symbolId}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {sym?.category} · <span className="font-mono">({selectedComponent.x}, {selectedComponent.y})</span>
                  </div>
                </div>

                {/* Reference & Value */}
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Reference Designator
                      </label>
                      <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedComponent.showReference}
                          onChange={(e) =>
                            onUpdateComponent(selectedComponent.id, {
                              showReference: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        Show
                      </label>
                    </div>
                    <input
                      type="text"
                      value={selectedComponent.reference}
                      onChange={(e) =>
                        onUpdateComponent(selectedComponent.id, { reference: e.target.value })
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Value / Part Number
                      </label>
                      <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedComponent.showValue}
                          onChange={(e) =>
                            onUpdateComponent(selectedComponent.id, {
                              showValue: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        Show
                      </label>
                    </div>
                    <input
                      type="text"
                      value={selectedComponent.value}
                      onChange={(e) =>
                        onUpdateComponent(selectedComponent.id, { value: e.target.value })
                      }
                      className="w-full h-8 px-2.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                {/* Label Position */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Label Placement
                  </label>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                    {(['top', 'bottom', 'left', 'right'] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() =>
                          onUpdateComponent(selectedComponent.id, { labelPosition: pos })
                        }
                        className={`py-1 text-[11px] font-medium capitalize rounded transition-colors ${
                          selectedComponent.labelPosition === pos
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Transform */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Orientation
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {selectedComponent.rotation}°
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRotateSelected(-90)}
                      title="Rotate 90° CCW"
                      className="h-8 flex items-center justify-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-700 dark:text-slate-200"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRotateSelected(90)}
                      title="Rotate 90° CW (R)"
                      className="h-8 flex items-center justify-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-slate-700 dark:text-slate-200"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onFlipSelected('x')}
                      title="Mirror Horizontal (F)"
                      className={`h-8 flex items-center justify-center border rounded-md transition-colors ${
                        selectedComponent.flipX
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-600 dark:text-blue-300'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onFlipSelected('y')}
                      title="Mirror Vertical"
                      className={`h-8 flex items-center justify-center border rounded-md transition-colors ${
                        selectedComponent.flipY
                          ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 text-blue-600 dark:text-blue-300'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <FlipVertical2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1 mt-1.5">
                    {([0, 90, 180, 270] as RotationAngle[]).map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() =>
                          onUpdateComponent(selectedComponent.id, { rotation: deg })
                        }
                        className={`py-1 text-[11px] font-mono rounded border transition-colors ${
                          selectedComponent.rotation === deg
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pinout Table */}
                {worldPins.length > 0 && (
                  <div>
                    <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Terminals
                    </div>
                    <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                      <table className="w-full text-[11px] font-mono">
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {worldPins.map((p) => (
                            <tr key={p.id}>
                              <td className="py-1 px-2.5 font-semibold text-slate-700 dark:text-slate-200">
                                {p.label || p.id}
                              </td>
                              <td className="py-1 px-2.5 text-right text-slate-400">
                                {p.x}, {p.y}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onDuplicateSelected}
                    className="h-8 px-2.5 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md flex items-center justify-center gap-1.5 text-slate-700 dark:text-slate-200"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="h-8 px-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-950/60 rounded-md flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* SINGLE WIRE */}
          {selectedWire && (
            <div className="space-y-4">
              <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Wire Trace
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {selectedWire.points.length} vertices
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Signal Color
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {WIRE_COLORS.map((c) => {
                    const active = selectedWire.color === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onUpdateWire(selectedWire.id, { color: c.id })}
                        title={c.label}
                        className={`h-8 rounded-md border flex items-center justify-center transition-all ${
                          active
                            ? 'border-blue-600 ring-1 ring-blue-600/30 bg-white dark:bg-slate-800'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-sm border border-black/10"
                          style={{
                            backgroundColor: c.hex ?? '#0f172a',
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Line Style
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                  {(['solid', 'dashed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onUpdateWire(selectedWire.id, { style: st })}
                      className={`py-1 text-xs font-medium capitalize rounded transition-colors ${
                        selectedWire.style === st
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Stroke Weight
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                  {[1.5, 2, 3].map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() => onUpdateWire(selectedWire.id, { strokeWidth: sw })}
                      className={`py-1 text-xs font-mono rounded transition-colors ${
                        selectedWire.strokeWidth === sw
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {sw}px
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onDeleteSelected}
                className="w-full h-8 px-3 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-950/60 rounded-md flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Wire</span>
              </button>
            </div>
          )}

          {/* SINGLE TEXT ANNOTATION */}
          {selectedAnnotation && (
            <div className="space-y-4">
              <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Text Annotation
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  ({selectedAnnotation.x}, {selectedAnnotation.y})
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Label Text
                </label>
                <textarea
                  rows={2}
                  value={selectedAnnotation.text}
                  onChange={(e) =>
                    onUpdateAnnotation(selectedAnnotation.id, { text: e.target.value })
                  }
                  className="w-full p-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Font Size
                  </label>
                  <select
                    value={selectedAnnotation.fontSize}
                    onChange={(e) =>
                      onUpdateAnnotation(selectedAnnotation.id, {
                        fontSize: Number(e.target.value),
                      })
                    }
                    className="w-full h-8 px-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    {[10, 12, 14, 16, 20, 24].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}px
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Weight
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAnnotation(selectedAnnotation.id, {
                        bold: !selectedAnnotation.bold,
                      })
                    }
                    className={`w-full h-8 text-xs font-medium rounded-md border transition-colors ${
                      selectedAnnotation.bold
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {selectedAnnotation.bold ? 'SemiBold' : 'Regular'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Alignment
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                  {(
                    [
                      { id: 'start', label: 'Left' },
                      { id: 'middle', label: 'Center' },
                      { id: 'end', label: 'Right' },
                    ] as const
                  ).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() =>
                        onUpdateAnnotation(selectedAnnotation.id, { align: al.id })
                      }
                      className={`py-1 text-[11px] font-medium rounded transition-colors ${
                        selectedAnnotation.align === al.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {al.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onDeleteSelected}
                className="w-full h-8 px-3 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 hover:bg-rose-100 dark:hover:bg-rose-950/60 rounded-md flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Note</span>
              </button>
            </div>
          )}

          {/* EMPTY SELECTION -> SHEET & SUMMARY */}
          {selection.length === 0 && (
            <div className="space-y-5">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Sheet Metadata
                </h3>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Author / Designer
                  </label>
                  <input
                    type="text"
                    value={doc.meta.author}
                    onChange={(e) => onUpdateMeta({ author: e.target.value })}
                    placeholder="Engineer name"
                    className="w-full h-8 px-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Revision
                  </label>
                  <input
                    type="text"
                    value={doc.meta.revision}
                    onChange={(e) => onUpdateMeta({ revision: e.target.value })}
                    placeholder="Rev 1.0"
                    className="w-full h-8 px-2.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
                  Canvas Background
                </h3>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
                  {(
                    [
                      { id: 'blank', label: 'Blank' },
                      { id: 'dots', label: 'Dots' },
                      { id: 'grid', label: 'Solid Grid' },
                    ] as const
                  ).map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => onBackgroundPatternChange(bg.id)}
                      className={`py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                        backgroundPattern === bg.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {bg.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
                  Schematic Summary
                </h3>
                <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
                  <dt className="text-slate-500 dark:text-slate-400">Components</dt>
                  <dd className="text-right font-mono font-medium text-slate-800 dark:text-slate-100">
                    {doc.components.length}
                  </dd>
                  <dt className="text-slate-500 dark:text-slate-400">Wire Segments</dt>
                  <dd className="text-right font-mono font-medium text-slate-800 dark:text-slate-100">
                    {doc.wires.length}
                  </dd>
                  <dt className="text-slate-500 dark:text-slate-400">Junction Nodes</dt>
                  <dd className="text-right font-mono font-medium text-slate-800 dark:text-slate-100">
                    {junctionCount}
                  </dd>
                  <dt className="text-slate-500 dark:text-slate-400">Annotations</dt>
                  <dd className="text-right font-mono font-medium text-slate-800 dark:text-slate-100">
                    {doc.annotations.length}
                  </dd>
                </dl>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100 mb-2">
                  Shortcuts
                </h3>
                <div className="space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex justify-between">
                    <span>Select / Move</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">V</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Draw Wire</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">W</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Text Note</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">T</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Pan Canvas</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">H / Space+Drag</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Rotate / Flip</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">R / F</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Flip Wire Bend</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">Space</kbd>
                  </div>
                  <div className="flex justify-between">
                    <span>Delete Selected</span>
                    <kbd className="font-mono text-slate-700 dark:text-slate-200">Del</kbd>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
