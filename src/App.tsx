import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { PropertiesPanel } from './components/PropertiesPanel';
import { SchematicCanvas } from './components/SchematicCanvas';
import { SymbolPalette } from './components/SymbolPalette';
import { TopBar } from './components/TopBar';
import { SYMBOL_MAP } from './data/symbols';
import { SCHEMATIC_TEMPLATES, SchematicTemplate } from './data/templates';
import {
  BackgroundPattern,
  PlacedComponent,
  Point,
  RotationAngle,
  SchematicDocument,
  SelectionItem,
  TextAnnotation,
  ToolMode,
  Wire,
} from './types/circuit';
import { triggerFileDownload } from './utils/exportSchematic';
import { getNextReference } from './utils/geometry';

const STORAGE_KEY = 'tracedraft.document.v1';
const THEME_KEY = 'tracedraft.theme.v1';
const BG_KEY = 'ohmstudio.bg.v1';
const MAX_HISTORY = 60;

function cloneDoc(doc: SchematicDocument): SchematicDocument {
  return JSON.parse(JSON.stringify(doc)) as SchematicDocument;
}

function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function loadInitialDocument(): SchematicDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SchematicDocument;
      if (parsed && Array.isArray(parsed.components) && Array.isArray(parsed.wires)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to default template
  }
  return cloneDoc(SCHEMATIC_TEMPLATES[0].document);
}

export default function App() {
  const [doc, setDoc] = useState<SchematicDocument>(loadInitialDocument);
  const [past, setPast] = useState<SchematicDocument[]>([]);
  const [future, setFuture] = useState<SchematicDocument[]>([]);
  const [selection, setSelection] = useState<SelectionItem[]>([]);
  const [tool, setTool] = useState<ToolMode>('select');
  const [activeSymbolId, setActiveSymbolId] = useState<string | null>(null);
  const [placeRotation, setPlaceRotation] = useState<RotationAngle>(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [viewResetNonce, setViewResetNonce] = useState(0);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [backgroundPattern, setBackgroundPattern] = useState<BackgroundPattern>(() => {
    try {
      const saved = localStorage.getItem(BG_KEY);
      if (saved === 'blank' || saved === 'dots' || saved === 'grid') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'dots';
  });

  // Captures pre-drag document snapshot for smooth live drag + single Undo step
  const preDragDocRef = useRef<SchematicDocument | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(BG_KEY, backgroundPattern);
    } catch {
      // Ignore storage errors
    }
  }, [backgroundPattern]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      // Ignore quota errors
    }
  }, [doc]);

  const commitChange = useCallback((updater: (prev: SchematicDocument) => SchematicDocument) => {
    setDoc((prev) => {
      const next = updater(prev);
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cloneDoc(prev)]);
      setFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setFuture((f) => [cloneDoc(doc), ...f]);
      setDoc(previous);
      setSelection([]);
      return p.slice(0, -1);
    });
  }, [doc]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((p) => [...p, cloneDoc(doc)]);
      setDoc(next);
      setSelection([]);
      return f.slice(1);
    });
  }, [doc]);

  const handleSelectSymbolFromPalette = useCallback((symbolId: string) => {
    setActiveSymbolId(symbolId);
    setPlaceRotation(0);
    setTool('place');
    setSelection([]);
  }, []);

  const handleCancelPlace = useCallback(() => {
    setActiveSymbolId(null);
    setTool('select');
  }, []);

  const handleToolChange = useCallback((nextTool: ToolMode) => {
    if (nextTool !== 'place') {
      setActiveSymbolId(null);
    }
    setTool(nextTool);
  }, []);

  const handlePlaceComponent = useCallback(
    (symbolId: string, x: number, y: number, rotation: RotationAngle) => {
      const sym = SYMBOL_MAP[symbolId];
      if (!sym) return;
      const newId = createId('cmp');
      commitChange((prev) => {
        const ref = getNextReference(sym.defaultPrefix, prev.components);
        const comp: PlacedComponent = {
          id: newId,
          symbolId,
          x,
          y,
          rotation,
          reference: ref,
          value: sym.defaultValue,
          showReference: sym.defaultPrefix !== 'GND',
          showValue: sym.defaultPrefix !== 'GND',
          labelPosition: rotation === 90 || rotation === 270 ? 'right' : 'top',
        };
        return {
          ...prev,
          components: [...prev.components, comp],
        };
      });
    },
    [commitChange]
  );

  const handleMoveSelection = useCallback(
    (
      delta: Point,
      snapshot: {
        components: Array<{ id: string; x: number; y: number }>;
        wires: Array<{ id: string; points: Point[] }>;
        annotations: Array<{ id: string; x: number; y: number }>;
      },
      commit: boolean
    ) => {
      if (!preDragDocRef.current) {
        preDragDocRef.current = cloneDoc(doc);
      }

      const compMap = new Map(snapshot.components.map((c) => [c.id, c]));
      const wireMap = new Map(snapshot.wires.map((w) => [w.id, w]));
      const annMap = new Map(snapshot.annotations.map((a) => [a.id, a]));

      const applyMove = (base: SchematicDocument): SchematicDocument => ({
        ...base,
        components: base.components.map((c) => {
          const orig = compMap.get(c.id);
          return orig ? { ...c, x: orig.x + delta.x, y: orig.y + delta.y } : c;
        }),
        wires: base.wires.map((w) => {
          const orig = wireMap.get(w.id);
          return orig
            ? {
                ...w,
                points: orig.points.map((pt) => ({
                  x: pt.x + delta.x,
                  y: pt.y + delta.y,
                })),
              }
            : w;
        }),
        annotations: base.annotations.map((a) => {
          const orig = annMap.get(a.id);
          return orig ? { ...a, x: orig.x + delta.x, y: orig.y + delta.y } : a;
        }),
      });

      setDoc((prev) => applyMove(prev));

      if (commit && preDragDocRef.current) {
        const before = preDragDocRef.current;
        preDragDocRef.current = null;
        if (delta.x !== 0 || delta.y !== 0) {
          setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), before]);
          setFuture([]);
        }
      }
    },
    [doc]
  );

  const handleAddWire = useCallback(
    (points: Point[]) => {
      const id = createId('w');
      commitChange((prev) => ({
        ...prev,
        wires: [
          ...prev.wires,
          {
            id,
            points,
            color: 'default',
            strokeWidth: 2,
            style: 'solid',
          },
        ],
      }));
    },
    [commitChange]
  );

  const handleUpdateWirePoints = useCallback(
    (id: string, points: Point[], commit: boolean) => {
      if (!preDragDocRef.current) {
        preDragDocRef.current = cloneDoc(doc);
      }

      setDoc((prev) => ({
        ...prev,
        wires: prev.wires.map((w) => (w.id === id ? { ...w, points } : w)),
      }));

      if (commit && preDragDocRef.current) {
        const before = preDragDocRef.current;
        preDragDocRef.current = null;
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), before]);
        setFuture([]);
      }
    },
    [doc]
  );

  const handleAddAnnotation = useCallback(
    (x: number, y: number, text: string) => {
      const id = createId('ann');
      commitChange((prev) => ({
        ...prev,
        annotations: [
          ...prev.annotations,
          {
            id,
            x,
            y,
            text,
            fontSize: 12,
            color: 'default',
            bold: false,
            align: 'start',
          },
        ],
      }));
      setSelection([{ kind: 'annotation', id }]);
      setTool('select');
    },
    [commitChange]
  );

  const handleRotateSelected = useCallback(
    (delta: 90 | -90 = 90) => {
      if (tool === 'place') {
        setPlaceRotation((r) => (((r + delta + 360) % 360) as RotationAngle));
        return;
      }
      const compIds = new Set(
        selection.filter((s) => s.kind === 'component').map((s) => s.id)
      );
      if (compIds.size === 0) return;

      commitChange((prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          compIds.has(c.id)
            ? { ...c, rotation: (((c.rotation + delta + 360) % 360) as RotationAngle) }
            : c
        ),
      }));
    },
    [commitChange, selection, tool]
  );

  const handleFlipSelected = useCallback(
    (axis: 'x' | 'y') => {
      const compIds = new Set(
        selection.filter((s) => s.kind === 'component').map((s) => s.id)
      );
      if (compIds.size === 0) return;
      commitChange((prev) => ({
        ...prev,
        components: prev.components.map((c) => {
          if (!compIds.has(c.id)) return c;
          return axis === 'x' ? { ...c, flipX: !c.flipX } : { ...c, flipY: !c.flipY };
        }),
      }));
    },
    [commitChange, selection]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selection.length === 0) return;
    const compIds = new Set(selection.filter((s) => s.kind === 'component').map((s) => s.id));
    const wireIds = new Set(selection.filter((s) => s.kind === 'wire').map((s) => s.id));
    const annIds = new Set(selection.filter((s) => s.kind === 'annotation').map((s) => s.id));

    const nextSelection: SelectionItem[] = [];
    commitChange((prev) => {
      const newComps: PlacedComponent[] = [];
      let workingComps = [...prev.components];
      for (const c of prev.components) {
        if (!compIds.has(c.id)) continue;
        const sym = SYMBOL_MAP[c.symbolId];
        const prefix = sym?.defaultPrefix ?? 'X';
        const ref = getNextReference(prefix, workingComps);
        const newId = createId('cmp');
        const copy: PlacedComponent = {
          ...c,
          id: newId,
          x: c.x + 40,
          y: c.y + 40,
          reference: ref,
        };
        newComps.push(copy);
        workingComps.push(copy);
        nextSelection.push({ kind: 'component', id: newId });
      }

      const newWires: Wire[] = [];
      for (const w of prev.wires) {
        if (!wireIds.has(w.id)) continue;
        const newId = createId('w');
        newWires.push({
          ...w,
          id: newId,
          points: w.points.map((p) => ({ x: p.x + 40, y: p.y + 40 })),
        });
        nextSelection.push({ kind: 'wire', id: newId });
      }

      const newAnns: TextAnnotation[] = [];
      for (const a of prev.annotations) {
        if (!annIds.has(a.id)) continue;
        const newId = createId('ann');
        newAnns.push({ ...a, id: newId, x: a.x + 40, y: a.y + 40 });
        nextSelection.push({ kind: 'annotation', id: newId });
      }

      return {
        ...prev,
        components: [...prev.components, ...newComps],
        wires: [...prev.wires, ...newWires],
        annotations: [...prev.annotations, ...newAnns],
      };
    });
    setSelection(nextSelection);
  }, [commitChange, selection]);

  const handleDeleteSelected = useCallback(() => {
    if (selection.length === 0) return;
    const compIds = new Set(selection.filter((s) => s.kind === 'component').map((s) => s.id));
    const wireIds = new Set(selection.filter((s) => s.kind === 'wire').map((s) => s.id));
    const annIds = new Set(selection.filter((s) => s.kind === 'annotation').map((s) => s.id));

    commitChange((prev) => ({
      ...prev,
      components: prev.components.filter((c) => !compIds.has(c.id)),
      wires: prev.wires.filter((w) => !wireIds.has(w.id)),
      annotations: prev.annotations.filter((a) => !annIds.has(a.id)),
    }));
    setSelection([]);
  }, [commitChange, selection]);

  const handleUpdateComponent = useCallback(
    (id: string, patch: Partial<PlacedComponent>) => {
      commitChange((prev) => ({
        ...prev,
        components: prev.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [commitChange]
  );

  const handleUpdateWire = useCallback(
    (id: string, patch: Partial<Wire>) => {
      commitChange((prev) => ({
        ...prev,
        wires: prev.wires.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      }));
    },
    [commitChange]
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<TextAnnotation>) => {
      commitChange((prev) => ({
        ...prev,
        annotations: prev.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
    },
    [commitChange]
  );

  const handleUpdateMeta = useCallback(
    (patch: Partial<SchematicDocument['meta']>) => {
      setDoc((prev) => ({
        ...prev,
        meta: { ...prev.meta, ...patch },
      }));
    },
    []
  );

  const handleSelectTemplate = useCallback(
    (template: SchematicTemplate) => {
      commitChange(() => cloneDoc(template.document));
      setSelection([]);
      setTool('select');
      setActiveSymbolId(null);
      setViewResetNonce((n) => n + 1);
    },
    [commitChange]
  );

  const handleExportJSON = useCallback(() => {
    const json = JSON.stringify(doc, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const slug = (doc.meta.title || 'circuit').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerFileDownload(blob, `${slug}.tracedraft.json`);
  }, [doc]);

  const handleImportJSON = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as SchematicDocument;
        if (parsed && Array.isArray(parsed.components) && Array.isArray(parsed.wires)) {
          commitChange(() => ({
            meta: parsed.meta ?? { title: file.name.replace(/\.json$/i, ''), author: '', revision: 'Rev 1.0' },
            components: parsed.components,
            wires: parsed.wires,
            annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
          }));
          setSelection([]);
          setViewResetNonce((n) => n + 1);
        }
      } catch {
        // Ignore invalid JSON files
      }
    },
    [commitChange]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setExportOpen(true);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (!mod && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case 'v':
            handleToolChange('select');
            break;
          case 'w':
            handleToolChange('wire');
            break;
          case 't':
            handleToolChange('text');
            break;
          case 'h':
            handleToolChange('pan');
            break;
          case 'r':
            handleRotateSelected(90);
            break;
          case 'f':
            handleFlipSelected('x');
            break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleDeleteSelected,
    handleDuplicateSelected,
    handleFlipSelected,
    handleRedo,
    handleRotateSelected,
    handleToolChange,
    handleUndo,
    selection.length,
  ]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        title={doc.meta.title}
        onTitleChange={(title) => handleUpdateMeta({ title })}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSelectTemplate={handleSelectTemplate}
        onExportJSON={handleExportJSON}
        onImportJSON={handleImportJSON}
        onOpenExportModal={() => setExportOpen(true)}
        isDark={isDark}
        onToggleDark={() => setIsDark((d) => !d)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <SymbolPalette
          activeSymbolId={tool === 'place' ? activeSymbolId : null}
          onSelectSymbol={handleSelectSymbolFromPalette}
          isDark={isDark}
        />

        <SchematicCanvas
          doc={doc}
          tool={tool}
          onToolChange={handleToolChange}
          activeSymbolId={activeSymbolId}
          placeRotation={placeRotation}
          onCancelPlace={handleCancelPlace}
          selection={selection}
          onSelectionChange={setSelection}
          onPlaceComponent={handlePlaceComponent}
          onMoveSelection={handleMoveSelection}
          onAddWire={handleAddWire}
          onUpdateWirePoints={handleUpdateWirePoints}
          onAddAnnotation={handleAddAnnotation}
          onRotateSelected={() => handleRotateSelected(90)}
          onDeleteSelected={handleDeleteSelected}
          isDark={isDark}
          backgroundPattern={backgroundPattern}
          onBackgroundPatternChange={setBackgroundPattern}
          viewResetNonce={viewResetNonce}
        />

        <PropertiesPanel
          doc={doc}
          selection={selection}
          backgroundPattern={backgroundPattern}
          onBackgroundPatternChange={setBackgroundPattern}
          onUpdateMeta={handleUpdateMeta}
          onUpdateComponent={handleUpdateComponent}
          onUpdateWire={handleUpdateWire}
          onUpdateAnnotation={handleUpdateAnnotation}
          onRotateSelected={handleRotateSelected}
          onFlipSelected={handleFlipSelected}
          onDuplicateSelected={handleDuplicateSelected}
          onDeleteSelected={handleDeleteSelected}
          onSelectSingle={(item) => {
            setSelection([item]);
            setTool('select');
          }}
        />
      </div>

      {exportOpen && (
        <ExportModal
          doc={doc}
          isOpen={exportOpen}
          initialDark={isDark}
          initialBackgroundPattern={backgroundPattern}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
