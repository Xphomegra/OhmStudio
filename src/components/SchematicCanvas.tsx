import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Hand,
  Magnet,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  RotateCw,
  Spline,
  Trash2,
  Type,
} from 'lucide-react';
import { SYMBOL_MAP } from '../data/symbols';
import {
  BackgroundPattern,
  GRID_SIZE,
  PlacedComponent,
  Point,
  RotationAngle,
  SchematicDocument,
  SelectionItem,
  TextAnnotation,
  ToolMode,
  Wire,
} from '../types/circuit';
import {
  buildOrthogonalPath,
  computeJunctionDots,
  getComponentLabelCoords,
  getComponentWorldBounds,
  getComponentWorldPins,
  getSchematicBoundingBox,
  pointToSegmentDistance,
  simplifyWirePoints,
  snapToGrid,
} from '../utils/geometry';
import { SymbolPrimitives } from './SymbolRenderer';

interface SchematicCanvasProps {
  doc: SchematicDocument;
  tool: ToolMode;
  onToolChange: (tool: ToolMode) => void;
  activeSymbolId: string | null;
  placeRotation: RotationAngle;
  onCancelPlace: () => void;
  selection: SelectionItem[];
  onSelectionChange: (sel: SelectionItem[]) => void;
  onPlaceComponent: (symbolId: string, x: number, y: number, rotation: RotationAngle) => void;
  onMoveSelection: (
    delta: Point,
    initialSnapshot: {
      components: Array<{ id: string; x: number; y: number }>;
      wires: Array<{ id: string; points: Point[] }>;
      annotations: Array<{ id: string; x: number; y: number }>;
    },
    commit: boolean
  ) => void;
  onAddWire: (points: Point[]) => void;
  onUpdateWirePoints: (id: string, points: Point[], commit: boolean) => void;
  onAddAnnotation: (x: number, y: number, text: string) => void;
  onRotateSelected: () => void;
  onDeleteSelected: () => void;
  isDark: boolean;
  backgroundPattern: BackgroundPattern;
  onBackgroundPatternChange: (pattern: BackgroundPattern) => void;
  viewResetNonce: number;
}

interface DragState {
  mode: 'none' | 'pan' | 'move' | 'marquee' | 'wire_vertex';
  startScreen: Point;
  startWorld: Point;
  panOrigin: Point;
  moveSnapshot?: {
    components: Array<{ id: string; x: number; y: number }>;
    wires: Array<{ id: string; points: Point[] }>;
    annotations: Array<{ id: string; x: number; y: number }>;
  };
  marqueeRect?: { x1: number; y1: number; x2: number; y2: number };
  vertexTarget?: { wireId: string; index: number; origPoints: Point[] };
}

export const SchematicCanvas: React.FC<SchematicCanvasProps> = ({
  doc,
  tool,
  onToolChange,
  activeSymbolId,
  placeRotation,
  onCancelPlace,
  selection,
  onSelectionChange,
  onPlaceComponent,
  onMoveSelection,
  onAddWire,
  onUpdateWirePoints,
  onAddAnnotation,
  onRotateSelected,
  onDeleteSelected,
  isDark,
  backgroundPattern,
  onBackgroundPatternChange,
  viewResetNonce,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState<Point>({ x: 460, y: 310 });
  const [zoom, setZoom] = useState<number>(1);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [cursorWorld, setCursorWorld] = useState<Point>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  // Wire drawing state
  const [wirePoints, setWirePoints] = useState<Point[]>([]);
  const [horizontalFirst, setHorizontalFirst] = useState(true);
  const [snappedPin, setSnappedPin] = useState<{
    x: number;
    y: number;
    label?: string;
    compRef: string;
  } | null>(null);

  // Inline text prompt state
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(
    null
  );

  const [drag, setDrag] = useState<DragState>({
    mode: 'none',
    startScreen: { x: 0, y: 0 },
    startWorld: { x: 0, y: 0 },
    panOrigin: { x: 0, y: 0 },
  });

  const lastResetNonce = useRef<number>(-1);

  const fitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const bbox = getSchematicBoundingBox(doc);
    const contentW = Math.max(200, bbox.maxX - bbox.minX);
    const contentH = Math.max(160, bbox.maxY - bbox.minY);
    const padFactor = 0.82;
    const nextZoom = Math.min(
      1.6,
      Math.max(0.35, Math.min((rect.width * padFactor) / contentW, (rect.height * padFactor) / contentH))
    );
    const roundedZoom = Math.round(nextZoom * 20) / 20;
    const cx = (bbox.minX + bbox.maxX) / 2;
    const cy = (bbox.minY + bbox.maxY) / 2;

    setZoom(roundedZoom);
    setPan({
      x: rect.width / 2 - cx * roundedZoom,
      y: rect.height / 2 - cy * roundedZoom,
    });
  }, [doc]);

  useEffect(() => {
    if (lastResetNonce.current !== viewResetNonce) {
      lastResetNonce.current = viewResetNonce;
      fitToView();
    }
  }, [fitToView, viewResetNonce]);

  // All pins in world space for fast snapping
  const allPins = useMemo(() => {
    const list: Array<{ x: number; y: number; label?: string; compRef: string }> = [];
    for (const c of doc.components) {
      for (const p of getComponentWorldPins(c)) {
        list.push({ x: p.x, y: p.y, label: p.label, compRef: c.reference });
      }
    }
    return list;
  }, [doc.components]);

  const junctions = useMemo(() => computeJunctionDots(doc.wires), [doc.wires]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const getSnappedTarget = useCallback(
    (worldPt: Point) => {
      // Check pin snap first
      let bestPin: { x: number; y: number; label?: string; compRef: string } | null = null;
      let bestDist = 14 / zoom;
      for (const p of allPins) {
        const d = Math.hypot(worldPt.x - p.x, worldPt.y - p.y);
        if (d <= bestDist) {
          bestDist = d;
          bestPin = p;
        }
      }
      if (bestPin) {
        return { pt: { x: bestPin.x, y: bestPin.y }, pin: bestPin };
      }
      if (snapEnabled) {
        return {
          pt: { x: snapToGrid(worldPt.x), y: snapToGrid(worldPt.y) },
          pin: null,
        };
      }
      return {
        pt: { x: Math.round(worldPt.x), y: Math.round(worldPt.y) },
        pin: null,
      };
    },
    [allPins, snapEnabled, zoom]
  );

  const commitWireDraft = useCallback(
    (pts: Point[]) => {
      const cleaned = simplifyWirePoints(pts);
      if (cleaned.length >= 2) {
        onAddWire(cleaned);
      }
      setWirePoints([]);
    },
    [onAddWire]
  );

  // Keyboard handlers specific to canvas interactions (Space to flip wire bend / pan, Esc to finish wire)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (tool === 'wire' && wirePoints.length > 0) {
          setHorizontalFirst((v) => !v);
        } else {
          setSpacePressed(true);
        }
      } else if (e.key === 'Escape') {
        if (wirePoints.length > 0) {
          setWirePoints([]);
        } else if (textDraft) {
          setTextDraft(null);
        } else if (tool === 'place') {
          onCancelPlace();
        } else if (tool !== 'select') {
          onToolChange('select');
        } else {
          onSelectionChange([]);
        }
      } else if (e.key === 'Enter' && tool === 'wire' && wirePoints.length > 0) {
        e.preventDefault();
        commitWireDraft(wirePoints);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    commitWireDraft,
    onCancelPlace,
    onSelectionChange,
    onToolChange,
    textDraft,
    tool,
    wirePoints,
  ]);

  const isSelected = useCallback(
    (kind: SelectionItem['kind'], id: string) =>
      selection.some((s) => s.kind === kind && s.id === id),
    [selection]
  );

  const hitTestWorld = useCallback(
    (pt: Point): SelectionItem | null => {
      // 1. Check annotations (topmost)
      for (let i = doc.annotations.length - 1; i >= 0; i--) {
        const ann = doc.annotations[i];
        const w = Math.max(48, ann.text.length * ann.fontSize * 0.6);
        const h = ann.fontSize + 10;
        let x0 = ann.x;
        if (ann.align === 'middle') x0 = ann.x - w / 2;
        if (ann.align === 'end') x0 = ann.x - w;
        if (pt.x >= x0 - 6 && pt.x <= x0 + w + 6 && pt.y >= ann.y - h && pt.y <= ann.y + 8) {
          return { kind: 'annotation', id: ann.id };
        }
      }

      // 2. Check components
      for (let i = doc.components.length - 1; i >= 0; i--) {
        const comp = doc.components[i];
        const b = getComponentWorldBounds(comp);
        if (
          pt.x >= b.minX - 6 &&
          pt.x <= b.maxX + 6 &&
          pt.y >= b.minY - 6 &&
          pt.y <= b.maxY + 6
        ) {
          return { kind: 'component', id: comp.id };
        }
      }

      // 3. Check wires
      const tol = 8 / zoom;
      for (let i = doc.wires.length - 1; i >= 0; i--) {
        const wire = doc.wires[i];
        for (let j = 0; j < wire.points.length - 1; j++) {
          if (pointToSegmentDistance(pt, wire.points[j], wire.points[j + 1]) <= tol) {
            return { kind: 'wire', id: wire.id };
          }
        }
      }

      return null;
    },
    [doc.annotations, doc.components, doc.wires, zoom]
  );

  const isPointOnAnyWire = useCallback(
    (pt: Point, tol = 2) => {
      for (const w of doc.wires) {
        for (let i = 0; i < w.points.length - 1; i++) {
          if (pointToSegmentDistance(pt, w.points[i], w.points[i + 1]) <= tol) {
            return true;
          }
        }
      }
      return false;
    },
    [doc.wires]
  );

  const buildMoveSnapshot = useCallback(
    (sel: SelectionItem[]) => {
      const compIds = new Set(sel.filter((s) => s.kind === 'component').map((s) => s.id));
      const wireIds = new Set(sel.filter((s) => s.kind === 'wire').map((s) => s.id));
      const annIds = new Set(sel.filter((s) => s.kind === 'annotation').map((s) => s.id));
      return {
        components: doc.components
          .filter((c) => compIds.has(c.id))
          .map((c) => ({ id: c.id, x: c.x, y: c.y })),
        wires: doc.wires
          .filter((w) => wireIds.has(w.id))
          .map((w) => ({ id: w.id, points: w.points.map((p) => ({ ...p })) })),
        annotations: doc.annotations
          .filter((a) => annIds.has(a.id))
          .map((a) => ({ id: a.id, x: a.x, y: a.y })),
      };
    },
    [doc.annotations, doc.components, doc.wires]
  );

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (textDraft) {
      setTextDraft(null);
    }

    const worldPt = screenToWorld(e.clientX, e.clientY);

    // Middle mouse or Pan tool or Space+Left
    if (e.button === 1 || (e.button === 0 && (tool === 'pan' || spacePressed))) {
      e.preventDefault();
      setDrag({
        mode: 'pan',
        startScreen: { x: e.clientX, y: e.clientY },
        startWorld: worldPt,
        panOrigin: { ...pan },
      });
      return;
    }

    // Right click finishes wire or cancels placement
    if (e.button === 2) {
      e.preventDefault();
      if (tool === 'wire' && wirePoints.length > 0) {
        commitWireDraft(wirePoints);
      } else if (tool === 'place') {
        onCancelPlace();
      }
      return;
    }

    if (e.button !== 0) return;

    // Place Symbol Mode
    if (tool === 'place' && activeSymbolId) {
      const { pt } = getSnappedTarget(worldPt);
      onPlaceComponent(activeSymbolId, pt.x, pt.y, placeRotation);
      return;
    }

    // Text Annotation Mode
    if (tool === 'text') {
      const target = snapEnabled
        ? { x: snapToGrid(worldPt.x), y: snapToGrid(worldPt.y) }
        : { x: Math.round(worldPt.x), y: Math.round(worldPt.y) };
      setTextDraft({ x: target.x, y: target.y, value: '' });
      return;
    }

    // Wire Mode
    if (tool === 'wire') {
      const { pt, pin } = getSnappedTarget(worldPt);
      if (wirePoints.length === 0) {
        setWirePoints([pt]);
      } else {
        const last = wirePoints[wirePoints.length - 1];
        const seg = buildOrthogonalPath(last, pt, horizontalFirst);
        const nextPts = simplifyWirePoints([...wirePoints, ...seg.slice(1)]);

        // If user clicked onto a pin or an existing wire segment (T-junction), finish wire
        const hitPin = Boolean(pin && (pt.x !== wirePoints[0].x || pt.y !== wirePoints[0].y));
        const hitWire = isPointOnAnyWire(pt) && (pt.x !== wirePoints[0].x || pt.y !== wirePoints[0].y);
        if (hitPin || hitWire) {
          commitWireDraft(nextPts);
        } else {
          setWirePoints(nextPts);
        }
      }
      return;
    }

    // Select Mode: check vertex handles on selected single wire first
    if (selection.length === 1 && selection[0].kind === 'wire') {
      const selWire = doc.wires.find((w) => w.id === selection[0].id);
      if (selWire) {
        const vTol = 8 / zoom;
        const vIdx = selWire.points.findIndex(
          (vp) => Math.hypot(worldPt.x - vp.x, worldPt.y - vp.y) <= vTol
        );
        if (vIdx !== -1) {
          setDrag({
            mode: 'wire_vertex',
            startScreen: { x: e.clientX, y: e.clientY },
            startWorld: worldPt,
            panOrigin: { ...pan },
            vertexTarget: {
              wireId: selWire.id,
              index: vIdx,
              origPoints: selWire.points.map((p) => ({ ...p })),
            },
          });
          return;
        }
      }
    }

    const hit = hitTestWorld(worldPt);
    if (hit) {
      let nextSelection = selection;
      const already = isSelected(hit.kind, hit.id);

      if (e.shiftKey) {
        if (already) {
          nextSelection = selection.filter(
            (s) => !(s.kind === hit.kind && s.id === hit.id)
          );
        } else {
          nextSelection = [...selection, hit];
        }
        onSelectionChange(nextSelection);
        return;
      } else if (!already) {
        nextSelection = [hit];
        onSelectionChange(nextSelection);
      }

      setDrag({
        mode: 'move',
        startScreen: { x: e.clientX, y: e.clientY },
        startWorld: worldPt,
        panOrigin: { ...pan },
        moveSnapshot: buildMoveSnapshot(nextSelection),
      });
    } else {
      if (!e.shiftKey) {
        onSelectionChange([]);
      }
      setDrag({
        mode: 'marquee',
        startScreen: { x: e.clientX, y: e.clientY },
        startWorld: worldPt,
        panOrigin: { ...pan },
        marqueeRect: {
          x1: worldPt.x,
          y1: worldPt.y,
          x2: worldPt.x,
          y2: worldPt.y,
        },
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);
    const { pt: snapped, pin } = getSnappedTarget(worldPt);
    setCursorWorld(snapped);
    setSnappedPin(tool === 'wire' || tool === 'place' ? pin : null);

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.startScreen.x;
      const dy = e.clientY - drag.startScreen.y;
      setPan({ x: drag.panOrigin.x + dx, y: drag.panOrigin.y + dy });
      return;
    }

    if (drag.mode === 'move' && drag.moveSnapshot) {
      const rawDx = worldPt.x - drag.startWorld.x;
      const rawDy = worldPt.y - drag.startWorld.y;
      const dx = snapEnabled ? snapToGrid(rawDx) : Math.round(rawDx);
      const dy = snapEnabled ? snapToGrid(rawDy) : Math.round(rawDy);
      onMoveSelection({ x: dx, y: dy }, drag.moveSnapshot, false);
      return;
    }

    if (drag.mode === 'wire_vertex' && drag.vertexTarget) {
      const nextPts = drag.vertexTarget.origPoints.map((p, i) =>
        i === drag.vertexTarget!.index ? snapped : p
      );
      onUpdateWirePoints(drag.vertexTarget.wireId, nextPts, false);
      return;
    }

    if (drag.mode === 'marquee') {
      setDrag((prev) => ({
        ...prev,
        marqueeRect: {
          x1: prev.startWorld.x,
          y1: prev.startWorld.y,
          x2: worldPt.x,
          y2: worldPt.y,
        },
      }));
    }
  };

  const handleMouseUp = (e: React.MouseEvent<SVGSVGElement>) => {
    const worldPt = screenToWorld(e.clientX, e.clientY);

    if (drag.mode === 'move' && drag.moveSnapshot) {
      const rawDx = worldPt.x - drag.startWorld.x;
      const rawDy = worldPt.y - drag.startWorld.y;
      const dx = snapEnabled ? snapToGrid(rawDx) : Math.round(rawDx);
      const dy = snapEnabled ? snapToGrid(rawDy) : Math.round(rawDy);
      if (dx !== 0 || dy !== 0) {
        onMoveSelection({ x: dx, y: dy }, drag.moveSnapshot, true);
      }
    } else if (drag.mode === 'wire_vertex' && drag.vertexTarget) {
      const { pt: snapped } = getSnappedTarget(worldPt);
      const nextPts = simplifyWirePoints(
        drag.vertexTarget.origPoints.map((p, i) =>
          i === drag.vertexTarget!.index ? snapped : p
        )
      );
      onUpdateWirePoints(drag.vertexTarget.wireId, nextPts, true);
    } else if (drag.mode === 'marquee' && drag.marqueeRect) {
      const minX = Math.min(drag.marqueeRect.x1, drag.marqueeRect.x2);
      const maxX = Math.max(drag.marqueeRect.x1, drag.marqueeRect.x2);
      const minY = Math.min(drag.marqueeRect.y1, drag.marqueeRect.y2);
      const maxY = Math.max(drag.marqueeRect.y1, drag.marqueeRect.y2);
      if (maxX - minX > 6 || maxY - minY > 6) {
        const picked: SelectionItem[] = [];
        for (const c of doc.components) {
          if (c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY) {
            picked.push({ kind: 'component', id: c.id });
          }
        }
        for (const w of doc.wires) {
          if (w.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY)) {
            picked.push({ kind: 'wire', id: w.id });
          }
        }
        for (const a of doc.annotations) {
          if (a.x >= minX && a.x <= maxX && a.y >= minY && a.y <= maxY) {
            picked.push({ kind: 'annotation', id: a.id });
          }
        }
        onSelectionChange(picked);
      }
    }

    setDrag({
      mode: 'none',
      startScreen: { x: 0, y: 0 },
      startWorld: { x: 0, y: 0 },
      panOrigin: { ...pan },
    });
  };

  const handleDoubleClick = () => {
    if (tool === 'wire' && wirePoints.length >= 2) {
      commitWireDraft(wirePoints);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const scaleFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.min(3.5, Math.max(0.25, zoom * scaleFactor));
    const ratio = nextZoom / zoom;
    setZoom(nextZoom);
    setPan({
      x: mx - (mx - pan.x) * ratio,
      y: my - (my - pan.y) * ratio,
    });
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const symbolId = e.dataTransfer.getData('application/tracedraft-symbol');
    if (!symbolId || !SYMBOL_MAP[symbolId]) return;
    const worldPt = screenToWorld(e.clientX, e.clientY);
    const pt = snapEnabled
      ? { x: snapToGrid(worldPt.x), y: snapToGrid(worldPt.y) }
      : { x: Math.round(worldPt.x), y: Math.round(worldPt.y) };
    onPlaceComponent(symbolId, pt.x, pt.y, 0);
  };

  const inkColor = isDark ? '#f1f5f9' : '#0f172a';
  const subInkColor = isDark ? '#94a3b8' : '#475569';
  const canvasBg = isDark ? '#070b14' : '#ffffff';
  const gridDotColor = isDark ? '#334155' : '#cbd5e1';
  const minorGridColor = isDark ? '#151e30' : '#f1f5f9';
  const majorGridColor = isDark ? '#24314a' : '#e2e8f0';
  const activeColor = '#2563eb';

  const previewWirePoints = useMemo(() => {
    if (tool !== 'wire' || wirePoints.length === 0) return [];
    const last = wirePoints[wirePoints.length - 1];
    return buildOrthogonalPath(last, cursorWorld, horizontalFirst);
  }, [cursorWorld, horizontalFirst, tool, wirePoints]);

  const ghostSymbol = tool === 'place' && activeSymbolId ? SYMBOL_MAP[activeSymbolId] : null;

  const cursorClass =
    drag.mode === 'pan' || tool === 'pan' || spacePressed
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'wire' || tool === 'place' || tool === 'text'
      ? 'cursor-crosshair'
      : 'cursor-default';

  const minorStep = GRID_SIZE * zoom;
  const majorStep = GRID_SIZE * 5 * zoom;

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      onContextMenu={(e) => e.preventDefault()}
      className="relative flex-1 h-full overflow-hidden select-none"
      style={{ backgroundColor: canvasBg }}
    >
      {/* Interactive Vector Canvas */}
      <svg
        className={`w-full h-full block ${cursorClass}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
      >
        <defs>
          <pattern
            id="canvas-dot-grid"
            width={minorStep}
            height={minorStep}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${pan.x % minorStep}, ${pan.y % minorStep})`}
          >
            <circle cx={0} cy={0} r={Math.max(0.9, 1.1 * zoom)} fill={gridDotColor} />
          </pattern>
          <pattern
            id="canvas-minor-lines"
            width={minorStep}
            height={minorStep}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${minorStep} 0 L 0 0 0 ${minorStep}`}
              fill="none"
              stroke={minorGridColor}
              strokeWidth={1}
            />
          </pattern>
          <pattern
            id="canvas-major-lines"
            width={majorStep}
            height={majorStep}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${pan.x % majorStep}, ${pan.y % majorStep})`}
          >
            <rect width={majorStep} height={majorStep} fill="url(#canvas-minor-lines)" />
            <path
              d={`M ${majorStep} 0 L 0 0 0 ${majorStep}`}
              fill="none"
              stroke={majorGridColor}
              strokeWidth={1}
            />
          </pattern>
        </defs>

        {backgroundPattern === 'dots' && (
          <rect width="100%" height="100%" fill="url(#canvas-dot-grid)" />
        )}
        {backgroundPattern === 'grid' && (
          <rect width="100%" height="100%" fill="url(#canvas-major-lines)" />
        )}

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* Subtle Origin Crosshair */}
          {backgroundPattern !== 'blank' && (
            <g opacity={0.35} pointerEvents="none">
              <line x1={-12} y1={0} x2={12} y2={0} stroke="#64748b" strokeWidth={1 / zoom} />
              <line x1={0} y1={-12} x2={0} y2={12} stroke="#64748b" strokeWidth={1 / zoom} />
            </g>
          )}

          {/* Wires */}
          {doc.wires.map((wire: Wire) => {
            if (wire.points.length < 2) return null;
            const selected = isSelected('wire', wire.id);
            const ptsStr = wire.points.map((p) => `${p.x},${p.y}`).join(' ');
            const stroke = selected
              ? activeColor
              : wire.color === 'default'
              ? inkColor
              : wire.color;

            return (
              <g key={wire.id}>
                {/* Selection Halo */}
                {selected && (
                  <polyline
                    points={ptsStr}
                    fill="none"
                    stroke={activeColor}
                    strokeWidth={wire.strokeWidth + 6 / zoom}
                    strokeOpacity={0.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                <polyline
                  points={ptsStr}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={wire.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={wire.style === 'dashed' ? '6 4' : undefined}
                />
                {/* Draggable vertex handles when single wire is selected */}
                {selected &&
                  selection.length === 1 &&
                  wire.points.map((vp, idx) => (
                    <rect
                      key={idx}
                      x={vp.x - 4 / zoom}
                      y={vp.y - 4 / zoom}
                      width={8 / zoom}
                      height={8 / zoom}
                      fill="#ffffff"
                      stroke={activeColor}
                      strokeWidth={1.5 / zoom}
                      className="cursor-move"
                    />
                  ))}
              </g>
            );
          })}

          {/* Components */}
          {doc.components.map((comp: PlacedComponent) => {
            const sym = SYMBOL_MAP[comp.symbolId];
            if (!sym) return null;
            const selected = isSelected('component', comp.id);
            const bounds = getComponentWorldBounds(comp);
            const labelPos = getComponentLabelCoords(comp);
            const sx = comp.flipX ? -1 : 1;
            const sy = comp.flipY ? -1 : 1;
            const stroke = selected ? activeColor : inkColor;

            return (
              <g key={comp.id}>
                {selected && (
                  <rect
                    x={bounds.minX - 6}
                    y={bounds.minY - 6}
                    width={bounds.maxX - bounds.minX + 12}
                    height={bounds.maxY - bounds.minY + 12}
                    rx={3}
                    fill={activeColor}
                    fillOpacity={0.06}
                    stroke={activeColor}
                    strokeWidth={1.25 / zoom}
                    strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                  />
                )}
                <g
                  transform={`translate(${comp.x}, ${comp.y}) rotate(${comp.rotation}) scale(${sx}, ${sy})`}
                >
                  <SymbolPrimitives
                    symbol={sym}
                    strokeColor={stroke}
                    bgColor={canvasBg}
                    showPinDots={tool === 'wire' || selected}
                    pinDotColor={activeColor}
                  />
                </g>

                {comp.showReference && comp.reference && (
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill={selected ? activeColor : inkColor}
                    fontSize={11}
                    fontWeight={600}
                    textAnchor={labelPos.anchor}
                    dominantBaseline={labelPos.baseline}
                    fontFamily="'IBM Plex Mono', monospace"
                    pointerEvents="none"
                  >
                    {comp.reference}
                  </text>
                )}
                {comp.showValue && comp.value && (
                  <text
                    x={labelPos.x}
                    y={labelPos.y + (comp.showReference && comp.reference ? 13 : 0)}
                    fill={selected ? activeColor : subInkColor}
                    fontSize={10}
                    fontWeight={400}
                    textAnchor={labelPos.anchor}
                    dominantBaseline={labelPos.baseline}
                    fontFamily="'IBM Plex Mono', monospace"
                    pointerEvents="none"
                  >
                    {comp.value}
                  </text>
                )}
              </g>
            );
          })}

          {/* Automatic Junction Dots */}
          {junctions.map((j, idx) => (
            <circle key={idx} cx={j.x} cy={j.y} r={3.6} fill={inkColor} pointerEvents="none" />
          ))}

          {/* Text Annotations */}
          {doc.annotations.map((ann: TextAnnotation) => {
            const selected = isSelected('annotation', ann.id);
            const fill = selected
              ? activeColor
              : ann.color === 'default'
              ? inkColor
              : ann.color;
            return (
              <text
                key={ann.id}
                x={ann.x}
                y={ann.y}
                fill={fill}
                fontSize={ann.fontSize}
                fontWeight={ann.bold ? 600 : 400}
                textAnchor={ann.align}
                fontFamily="'IBM Plex Sans', sans-serif"
              >
                {ann.text}
              </text>
            );
          })}

          {/* Active Wire Drawing Preview */}
          {tool === 'wire' && wirePoints.length > 0 && (
            <g pointerEvents="none">
              {wirePoints.length >= 2 && (
                <polyline
                  points={wirePoints.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={activeColor}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {previewWirePoints.length >= 2 && (
                <polyline
                  points={previewWirePoints.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={activeColor}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              <circle cx={wirePoints[0].x} cy={wirePoints[0].y} r={3.5} fill={activeColor} />
            </g>
          )}

          {/* Pin Snap Indicator */}
          {snappedPin && (
            <g pointerEvents="none">
              <circle
                cx={snappedPin.x}
                cy={snappedPin.y}
                r={7 / zoom}
                fill={activeColor}
                fillOpacity={0.18}
                stroke={activeColor}
                strokeWidth={1.6 / zoom}
              />
              {snappedPin.label && (
                <g transform={`translate(${snappedPin.x + 10 / zoom}, ${snappedPin.y - 10 / zoom}) scale(${1 / zoom})`}>
                  <rect
                    x={-2}
                    y={-12}
                    width={Math.max(24, (snappedPin.compRef.length + snappedPin.label.length + 2) * 7)}
                    height={16}
                    rx={3}
                    fill={isDark ? '#1e293b' : '#0f172a'}
                  />
                  <text
                    x={3}
                    y={0}
                    fill="#ffffff"
                    fontSize={10}
                    fontFamily="'IBM Plex Mono', monospace"
                  >
                    {snappedPin.compRef}.{snappedPin.label}
                  </text>
                </g>
              )}
            </g>
          )}

          {/* Ghost Component Preview */}
          {ghostSymbol && (
            <g
              transform={`translate(${cursorWorld.x}, ${cursorWorld.y}) rotate(${placeRotation})`}
              opacity={0.6}
              pointerEvents="none"
            >
              <SymbolPrimitives
                symbol={ghostSymbol}
                strokeColor={activeColor}
                bgColor={canvasBg}
                showPinDots
                pinDotColor={activeColor}
              />
            </g>
          )}

          {/* Marquee Selection Box */}
          {drag.mode === 'marquee' && drag.marqueeRect && (
            <rect
              x={Math.min(drag.marqueeRect.x1, drag.marqueeRect.x2)}
              y={Math.min(drag.marqueeRect.y1, drag.marqueeRect.y2)}
              width={Math.abs(drag.marqueeRect.x2 - drag.marqueeRect.x1)}
              height={Math.abs(drag.marqueeRect.y2 - drag.marqueeRect.y1)}
              fill={activeColor}
              fillOpacity={0.08}
              stroke={activeColor}
              strokeWidth={1 / zoom}
              pointerEvents="none"
            />
          )}
        </g>
      </svg>

      {/* Left Floating Tool Rail */}
      <div className="absolute left-3 top-3 flex flex-col gap-1 p-1 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm z-10">
        {(
          [
            { id: 'select', icon: MousePointer2, label: 'Select (V)' },
            { id: 'wire', icon: Spline, label: 'Draw Wire (W)' },
            { id: 'text', icon: Type, label: 'Add Text Note (T)' },
            { id: 'pan', icon: Hand, label: 'Pan Canvas (H)' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => {
                setWirePoints([]);
                onToolChange(item.id);
              }}
              className={`w-8 h-8 flex items-center justify-center rounded-md transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        <div className="h-px bg-slate-200 dark:bg-slate-800 my-0.5" />

        <button
          type="button"
          title="Rotate 90° (R)"
          disabled={selection.every((s) => s.kind !== 'component') && tool !== 'place'}
          onClick={onRotateSelected}
          className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <RotateCw className="w-4 h-4" />
        </button>

        <button
          type="button"
          title="Delete Selected (Del)"
          disabled={selection.length === 0}
          onClick={onDeleteSelected}
          className="w-8 h-8 flex items-center justify-center rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Contextual Mode Hint (only shown while actively wiring or placing) */}
      {(tool === 'wire' || tool === 'place' || tool === 'text') && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-md shadow-xs text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap pointer-events-none z-10">
          {tool === 'wire' &&
            (wirePoints.length === 0
              ? 'Click any pin or grid intersection to start wire'
              : 'Click to add corner · Space to flip bend · Double-click or Esc to finish')}
          {tool === 'place' &&
            activeSymbolId &&
            `Click canvas to place ${SYMBOL_MAP[activeSymbolId]?.name} · Press R to rotate · Esc to cancel`}
          {tool === 'text' && 'Click anywhere on the canvas to place a text annotation'}
        </div>
      )}

      {/* Inline Text Entry Popover */}
      {textDraft && (
        <div
          className="absolute z-30 bg-white dark:bg-slate-900 border border-blue-600 rounded-md shadow-lg p-1.5 flex items-center gap-1.5"
          style={{
            left: Math.min(
              (containerRef.current?.clientWidth ?? 800) - 240,
              Math.max(56, textDraft.x * zoom + pan.x)
            ),
            top: Math.max(12, textDraft.y * zoom + pan.y - 20),
          }}
        >
          <input
            type="text"
            autoFocus
            value={textDraft.value}
            onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && textDraft.value.trim()) {
                onAddAnnotation(textDraft.x, textDraft.y, textDraft.value.trim());
                setTextDraft(null);
              } else if (e.key === 'Escape') {
                setTextDraft(null);
              }
            }}
            placeholder="Enter label text..."
            className="w-44 h-7 px-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (textDraft.value.trim()) {
                onAddAnnotation(textDraft.x, textDraft.y, textDraft.value.trim());
              }
              setTextDraft(null);
            }}
            className="h-7 px-2.5 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            Add
          </button>
        </div>
      )}

      {/* Bottom-Right Viewport Controls & Coordinates HUD */}
      <div className="absolute right-3 bottom-3 flex items-center gap-2 z-10">
        <div className="px-2.5 h-8 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-md flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <span>
            X:{cursorWorld.x} Y:{cursorWorld.y}
          </span>
        </div>

        <div className="flex items-center bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden h-8">
          {(
            [
              { id: 'blank', label: 'Blank' },
              { id: 'dots', label: 'Dots' },
              { id: 'grid', label: 'Grid' },
            ] as const
          ).map((bg, idx) => (
            <React.Fragment key={bg.id}>
              {idx > 0 && <span className="w-px h-4 bg-slate-200 dark:bg-slate-800" />}
              <button
                type="button"
                onClick={() => onBackgroundPatternChange(bg.id)}
                title={`Background: ${bg.label}`}
                className={`px-2.5 h-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                  backgroundPattern === bg.id
                    ? 'text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/50'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {bg.label}
              </button>
            </React.Fragment>
          ))}
          <span className="w-px h-4 bg-slate-200 dark:bg-slate-800" />
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            title="Toggle Grid Snap"
            className={`px-2 h-full flex items-center justify-center transition-colors ${
              snapEnabled
                ? 'text-blue-600 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/40'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden h-8">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100))}
            title="Zoom Out"
            className="px-2 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              fitToView();
            }}
            title="Zoom to Fit"
            className="px-2 h-full text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[46px]"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.5, Math.round((z + 0.15) * 100) / 100))}
            title="Zoom In"
            className="px-2 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-slate-200 dark:bg-slate-800" />
          <button
            type="button"
            onClick={fitToView}
            title="Fit Diagram in View"
            className="px-2 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
