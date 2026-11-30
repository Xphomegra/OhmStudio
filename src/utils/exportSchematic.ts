import { SYMBOL_MAP } from '../data/symbols';
import {
  ExportOptions,
  GRID_SIZE,
  PlacedComponent,
  SchematicDocument,
  SvgPrimitive,
} from '../types/circuit';
import {
  computeJunctionDots,
  getComponentLabelCoords,
  getSchematicBoundingBox,
} from './geometry';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolvePrimFill(
  fill: 'none' | 'current' | 'bg' | undefined,
  inkColor: string,
  fillBgColor: string
): string {
  if (fill === 'current') return inkColor;
  if (fill === 'bg') return fillBgColor;
  return 'none';
}

function serializePrimitive(
  prim: SvgPrimitive,
  inkColor: string,
  fillBgColor: string
): string {
  switch (prim.type) {
    case 'path': {
      const dash = prim.strokeDasharray ? ` stroke-dasharray="${prim.strokeDasharray}"` : '';
      return `<path d="${escapeXml(prim.d)}" stroke="${inkColor}" stroke-width="${prim.strokeWidth ?? 2}" fill="${resolvePrimFill(prim.fill, inkColor, fillBgColor)}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
    }
    case 'line': {
      const dash = prim.strokeDasharray ? ` stroke-dasharray="${prim.strokeDasharray}"` : '';
      return `<line x1="${prim.x1}" y1="${prim.y1}" x2="${prim.x2}" y2="${prim.y2}" stroke="${inkColor}" stroke-width="${prim.strokeWidth ?? 2}" stroke-linecap="round"${dash}/>`;
    }
    case 'rect':
      return `<rect x="${prim.x}" y="${prim.y}" width="${prim.width}" height="${prim.height}" rx="${prim.rx ?? 0}" stroke="${inkColor}" stroke-width="${prim.strokeWidth ?? 2}" fill="${resolvePrimFill(prim.fill, inkColor, fillBgColor)}" stroke-linejoin="round"/>`;
    case 'circle':
      return `<circle cx="${prim.cx}" cy="${prim.cy}" r="${prim.r}" stroke="${inkColor}" stroke-width="${prim.strokeWidth ?? 2}" fill="${resolvePrimFill(prim.fill, inkColor, fillBgColor)}"/>`;
    case 'polygon':
      return `<polygon points="${escapeXml(prim.points)}" stroke="${inkColor}" stroke-width="${prim.strokeWidth ?? 2}" fill="${resolvePrimFill(prim.fill, inkColor, fillBgColor)}" stroke-linejoin="round"/>`;
    case 'text':
      return `<text x="${prim.x}" y="${prim.y}" fill="${inkColor}" font-size="${prim.fontSize ?? 10}" font-weight="${prim.weight === 'bold' ? 600 : 500}" text-anchor="${prim.anchor ?? 'middle'}" font-family="'IBM Plex Mono', monospace">${escapeXml(prim.text)}</text>`;
  }
}

function serializeComponentLabel(
  comp: PlacedComponent,
  inkColor: string,
  subColor: string
): string {
  if (!comp.showReference && !comp.showValue) return '';
  const pos = getComponentLabelCoords(comp);
  const lines: string[] = [];

  if (comp.showReference && comp.reference) {
    lines.push(
      `<text x="${pos.x}" y="${pos.y}" fill="${inkColor}" font-size="11" font-weight="600" text-anchor="${pos.anchor}" dominant-baseline="${pos.baseline}" font-family="'IBM Plex Mono', monospace">${escapeXml(comp.reference)}</text>`
    );
  }
  if (comp.showValue && comp.value) {
    const valOffset = comp.showReference && comp.reference ? 13 : 0;
    lines.push(
      `<text x="${pos.x}" y="${pos.y + valOffset}" fill="${subColor}" font-size="10" font-weight="400" text-anchor="${pos.anchor}" dominant-baseline="${pos.baseline}" font-family="'IBM Plex Mono', monospace">${escapeXml(comp.value)}</text>`
    );
  }
  return lines.join('\n    ');
}

export function generateSchematicSVG(
  doc: SchematicDocument,
  options: ExportOptions
): { svg: string; width: number; height: number } {
  const bbox = getSchematicBoundingBox(doc);
  const pad = options.padding;
  const titleBlockHeight = options.includeTitleBlock ? 52 : 0;

  const minX = Math.floor((bbox.minX - pad) / GRID_SIZE) * GRID_SIZE;
  const minY = Math.floor((bbox.minY - pad) / GRID_SIZE) * GRID_SIZE;
  const rawWidth = Math.max(240, Math.ceil((bbox.maxX + pad - minX) / GRID_SIZE) * GRID_SIZE);
  const rawHeight =
    Math.max(180, Math.ceil((bbox.maxY + pad - minY) / GRID_SIZE) * GRID_SIZE) +
    titleBlockHeight;

  const isDark = options.theme === 'dark';
  const hasBg = options.includeBackground;

  const bgColor = !hasBg ? 'none' : isDark ? '#0b1120' : '#ffffff';
  const fillBgColor = !hasBg ? 'none' : isDark ? '#0b1120' : '#ffffff';
  const inkColor = isDark ? '#f1f5f9' : '#0f172a';
  const subColor = isDark ? '#94a3b8' : '#475569';
  const minorGridColor = isDark ? '#1e293b' : '#e2e8f0';
  const majorGridColor = isDark ? '#334155' : '#cbd5e1';
  const dotColor = isDark ? '#334155' : '#cbd5e1';
  const pinDotColor = isDark ? '#38bdf8' : '#2563eb';
  const borderColor = isDark ? '#334155' : '#cbd5e1';

  const junctions = computeJunctionDots(doc.wires);

  const wireMarkup = doc.wires
    .map((w) => {
      if (w.points.length < 2) return '';
      const pts = w.points.map((p) => `${p.x},${p.y}`).join(' ');
      const stroke = w.color === 'default' ? inkColor : w.color;
      const dash = w.style === 'dashed' ? ' stroke-dasharray="6 4"' : '';
      return `<polyline points="${pts}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${w.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
    })
    .filter(Boolean)
    .join('\n    ');

  const componentMarkup = doc.components
    .map((comp) => {
      const sym = SYMBOL_MAP[comp.symbolId];
      if (!sym) return '';
      const sx = comp.flipX ? -1 : 1;
      const sy = comp.flipY ? -1 : 1;
      const transform = `translate(${comp.x}, ${comp.y}) rotate(${comp.rotation}) scale(${sx}, ${sy})`;
      const prims = sym.primitives
        .map((p) => serializePrimitive(p, inkColor, fillBgColor))
        .join('\n      ');
      const pinDots = options.includePinDots
        ? sym.pins
            .map((pin) => `<circle cx="${pin.x}" cy="${pin.y}" r="2.2" fill="${pinDotColor}"/>`)
            .join('\n      ')
        : '';
      const labels = serializeComponentLabel(comp, inkColor, subColor);
      return `<g transform="${transform}">
      ${prims}
      ${pinDots}
    </g>
    ${labels}`;
    })
    .filter(Boolean)
    .join('\n    ');

  const junctionMarkup = junctions
    .map((j) => `<circle cx="${j.x}" cy="${j.y}" r="3.6" fill="${inkColor}"/>`)
    .join('\n    ');

  const annotationMarkup = doc.annotations
    .map((ann) => {
      const fill = ann.color === 'default' ? inkColor : ann.color;
      return `<text x="${ann.x}" y="${ann.y}" fill="${escapeXml(fill)}" font-size="${ann.fontSize}" font-weight="${ann.bold ? 600 : 400}" text-anchor="${ann.align}" font-family="'IBM Plex Sans', sans-serif">${escapeXml(ann.text)}</text>`;
    })
    .join('\n    ');

  const patternType = hasBg ? options.backgroundPattern : 'blank';
  const majorSize = GRID_SIZE * 5;

  let gridDef = '';
  let gridRect = '';

  if (patternType === 'dots') {
    gridDef = `<defs>
    <pattern id="schematic-dots" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse">
      <circle cx="0" cy="0" r="1.1" fill="${dotColor}"/>
    </pattern>
  </defs>`;
    gridRect = `<rect x="${minX}" y="${minY}" width="${rawWidth}" height="${rawHeight - titleBlockHeight}" fill="url(#schematic-dots)"/>`;
  } else if (patternType === 'grid') {
    gridDef = `<defs>
    <pattern id="schematic-minor-grid" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse">
      <path d="M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}" fill="none" stroke="${minorGridColor}" stroke-width="0.75"/>
    </pattern>
    <pattern id="schematic-major-grid" width="${majorSize}" height="${majorSize}" patternUnits="userSpaceOnUse">
      <rect width="${majorSize}" height="${majorSize}" fill="url(#schematic-minor-grid)"/>
      <path d="M ${majorSize} 0 L 0 0 0 ${majorSize}" fill="none" stroke="${majorGridColor}" stroke-width="1"/>
    </pattern>
  </defs>`;
    gridRect = `<rect x="${minX}" y="${minY}" width="${rawWidth}" height="${rawHeight - titleBlockHeight}" fill="url(#schematic-major-grid)"/>`;
  }

  const bgRect =
    bgColor !== 'none'
      ? `<rect x="${minX}" y="${minY}" width="${rawWidth}" height="${rawHeight}" fill="${bgColor}"/>`
      : '';

  const titleBlockY = minY + rawHeight - titleBlockHeight;
  const titleBlock = options.includeTitleBlock
    ? `<g>
      <rect x="${minX + 12}" y="${titleBlockY + 8}" width="${rawWidth - 24}" height="36" fill="${bgColor === 'none' ? 'none' : bgColor}" stroke="${borderColor}" stroke-width="1"/>
      <text x="${minX + 24}" y="${titleBlockY + 30}" fill="${inkColor}" font-size="12" font-weight="600" font-family="'IBM Plex Sans', sans-serif">${escapeXml(doc.meta.title || 'Untitled Circuit')}</text>
      <text x="${minX + rawWidth - 24}" y="${titleBlockY + 30}" fill="${subColor}" font-size="10" text-anchor="end" font-family="'IBM Plex Mono', monospace">${escapeXml([doc.meta.author, doc.meta.revision].filter(Boolean).join(' · ') || 'OhmStudio')}</text>
    </g>`
    : '';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${rawWidth} ${rawHeight}" width="${rawWidth}" height="${rawHeight}">
  ${gridDef}
  ${bgRect}
  ${gridRect}
  <g id="wires">
    ${wireMarkup}
  </g>
  <g id="components">
    ${componentMarkup}
  </g>
  <g id="junctions">
    ${junctionMarkup}
  </g>
  <g id="annotations">
    ${annotationMarkup}
  </g>
  ${titleBlock}
</svg>`;

  return { svg, width: rawWidth, height: rawHeight };
}

export function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportAsSVG(doc: SchematicDocument, options: ExportOptions) {
  const { svg } = generateSchematicSVG(doc, options);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const slug = (doc.meta.title || 'circuit').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerFileDownload(blob, `${slug}.svg`);
}

export async function exportAsPNG(
  doc: SchematicDocument,
  options: ExportOptions
): Promise<void> {
  const { svg, width, height } = generateSchematicSVG(doc, options);
  const scale = options.scale;
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not acquire 2D canvas context'));
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);

      canvas.toBlob(
        (pngBlob) => {
          if (!pngBlob) {
            reject(new Error('Failed to encode PNG'));
            return;
          }
          const slug = (doc.meta.title || 'circuit').toLowerCase().replace(/[^a-z0-9]+/g, '-');
          triggerFileDownload(pngBlob, `${slug}@${scale}x.png`);
          resolve();
        },
        'image/png',
        1.0
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize schematic SVG'));
    };
    img.src = url;
  });
}
