import { SYMBOL_MAP } from '../data/symbols';
import {
  GRID_SIZE,
  PlacedComponent,
  Point,
  SchematicDocument,
  Wire,
} from '../types/circuit';

export function snapToGrid(value: number, gridSize = GRID_SIZE): number {
  return Math.round(value / gridSize) * gridSize;
}

export function snapPointToGrid(pt: Point, gridSize = GRID_SIZE): Point {
  return {
    x: snapToGrid(pt.x, gridSize),
    y: snapToGrid(pt.y, gridSize),
  };
}

export function transformLocalPoint(
  local: Point,
  comp: Pick<PlacedComponent, 'x' | 'y' | 'rotation' | 'flipX' | 'flipY'>
): Point {
  const sx = comp.flipX ? -local.x : local.x;
  const sy = comp.flipY ? -local.y : local.y;

  let rx = sx;
  let ry = sy;

  switch (comp.rotation) {
    case 90:
      rx = -sy;
      ry = sx;
      break;
    case 180:
      rx = -sx;
      ry = -sy;
      break;
    case 270:
      rx = sy;
      ry = -sx;
      break;
    default:
      break;
  }

  return {
    x: comp.x + rx,
    y: comp.y + ry,
  };
}

export function getComponentWorldPins(comp: PlacedComponent) {
  const def = SYMBOL_MAP[comp.symbolId];
  if (!def) return [];
  return def.pins.map((pin) => {
    const world = transformLocalPoint({ x: pin.x, y: pin.y }, comp);
    return {
      id: pin.id,
      label: pin.label,
      x: world.x,
      y: world.y,
    };
  });
}

export function getComponentWorldBounds(comp: PlacedComponent) {
  const def = SYMBOL_MAP[comp.symbolId];
  if (!def) {
    return { minX: comp.x - 20, minY: comp.y - 20, maxX: comp.x + 20, maxY: comp.y + 20 };
  }
  const corners = [
    transformLocalPoint({ x: def.bounds.minX, y: def.bounds.minY }, comp),
    transformLocalPoint({ x: def.bounds.maxX, y: def.bounds.minY }, comp),
    transformLocalPoint({ x: def.bounds.maxX, y: def.bounds.maxY }, comp),
    transformLocalPoint({ x: def.bounds.minX, y: def.bounds.maxY }, comp),
  ];
  return {
    minX: Math.min(...corners.map((c) => c.x)),
    minY: Math.min(...corners.map((c) => c.y)),
    maxX: Math.max(...corners.map((c) => c.x)),
    maxY: Math.max(...corners.map((c) => c.y)),
  };
}

export function getComponentLabelCoords(comp: PlacedComponent): {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  baseline: 'auto' | 'middle' | 'hanging';
} {
  const b = getComponentWorldBounds(comp);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;

  switch (comp.labelPosition) {
    case 'top':
      return { x: cx, y: b.minY - 8, anchor: 'middle', baseline: 'auto' };
    case 'bottom':
      return { x: cx, y: b.maxY + 14, anchor: 'middle', baseline: 'auto' };
    case 'left':
      return { x: b.minX - 10, y: cy, anchor: 'end', baseline: 'middle' };
    case 'right':
      return { x: b.maxX + 10, y: cy, anchor: 'start', baseline: 'middle' };
  }
}

export function buildOrthogonalPath(
  start: Point,
  end: Point,
  horizontalFirst: boolean
): Point[] {
  if (start.x === end.x && start.y === end.y) {
    return [start];
  }
  if (start.x === end.x || start.y === end.y) {
    return [start, end];
  }
  const elbow: Point = horizontalFirst
    ? { x: end.x, y: start.y }
    : { x: start.x, y: end.y };
  return [start, elbow, end];
}

export function simplifyWirePoints(points: Point[]): Point[] {
  if (points.length <= 1) return points;
  const deduped: Point[] = [];
  for (const pt of points) {
    const prev = deduped[deduped.length - 1];
    if (!prev || prev.x !== pt.x || prev.y !== pt.y) {
      deduped.push(pt);
    }
  }
  if (deduped.length <= 2) return deduped;

  const simplified: Point[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i++) {
    const a = simplified[simplified.length - 1];
    const b = deduped[i];
    const c = deduped[i + 1];
    const collinearX = a.x === b.x && b.x === c.x;
    const collinearY = a.y === b.y && b.y === c.y;
    if (!collinearX && !collinearY) {
      simplified.push(b);
    }
  }
  simplified.push(deduped[deduped.length - 1]);
  return simplified;
}

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

export function isPointStrictlyOnSegment(p: Point, a: Point, b: Point, eps = 1): boolean {
  const isEndpoint =
    (Math.abs(p.x - a.x) <= eps && Math.abs(p.y - a.y) <= eps) ||
    (Math.abs(p.x - b.x) <= eps && Math.abs(p.y - b.y) <= eps);
  if (isEndpoint) return false;

  const minX = Math.min(a.x, b.x) - eps;
  const maxX = Math.max(a.x, b.x) + eps;
  const minY = Math.min(a.y, b.y) - eps;
  const maxY = Math.max(a.y, b.y) + eps;

  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
  return pointToSegmentDistance(p, a, b) <= eps;
}

export function computeJunctionDots(wires: Wire[]): Point[] {
  const junctions = new Map<string, Point>();
  const key = (p: Point) => `${Math.round(p.x)},${Math.round(p.y)}`;

  // Count how many wire segments terminate at each coordinate
  const degreeMap = new Map<string, { pt: Point; count: number }>();
  const endpoints: Array<{ pt: Point; wireId: string }> = [];

  for (const w of wires) {
    if (w.points.length < 2) continue;
    endpoints.push({ pt: w.points[0], wireId: w.id });
    endpoints.push({ pt: w.points[w.points.length - 1], wireId: w.id });

    for (let i = 0; i < w.points.length - 1; i++) {
      const a = w.points[i];
      const b = w.points[i + 1];
      if (a.x === b.x && a.y === b.y) continue;
      for (const pt of [a, b]) {
        const k = key(pt);
        const existing = degreeMap.get(k);
        if (existing) {
          existing.count += 1;
        } else {
          degreeMap.set(k, { pt, count: 1 });
        }
      }
    }
  }

  // 3 or more wire segments meeting at a vertex => junction
  for (const [k, info] of degreeMap.entries()) {
    if (info.count >= 3) {
      junctions.set(k, info.pt);
    }
  }

  // Any wire endpoint landing strictly inside another wire's segment => T-junction
  for (const ep of endpoints) {
    for (const w of wires) {
      for (let i = 0; i < w.points.length - 1; i++) {
        if (isPointStrictlyOnSegment(ep.pt, w.points[i], w.points[i + 1])) {
          junctions.set(key(ep.pt), ep.pt);
        }
      }
    }
  }

  return Array.from(junctions.values());
}

export function getSchematicBoundingBox(doc: SchematicDocument): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const comp of doc.components) {
    const b = getComponentWorldBounds(comp);
    minX = Math.min(minX, b.minX - 36);
    minY = Math.min(minY, b.minY - 32);
    maxX = Math.max(maxX, b.maxX + 36);
    maxY = Math.max(maxY, b.maxY + 32);
  }

  for (const wire of doc.wires) {
    for (const pt of wire.points) {
      minX = Math.min(minX, pt.x - 10);
      minY = Math.min(minY, pt.y - 10);
      maxX = Math.max(maxX, pt.x + 10);
      maxY = Math.max(maxY, pt.y + 10);
    }
  }

  for (const ann of doc.annotations) {
    const estW = Math.max(60, ann.text.length * ann.fontSize * 0.65);
    minX = Math.min(minX, ann.x - estW / 2);
    minY = Math.min(minY, ann.y - ann.fontSize - 8);
    maxX = Math.max(maxX, ann.x + estW / 2);
    maxY = Math.max(maxY, ann.y + 12);
  }

  if (!Number.isFinite(minX)) {
    return { minX: -320, minY: -220, maxX: 320, maxY: 220 };
  }

  return { minX, minY, maxX, maxY };
}

export function getNextReference(prefix: string, components: PlacedComponent[]): string {
  const regex = new RegExp(`^${prefix}(\\d+)$`, 'i');
  let maxNum = 0;
  for (const c of components) {
    const match = c.reference.match(regex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${maxNum + 1}`;
}
