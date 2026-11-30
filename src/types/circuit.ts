export const GRID_SIZE = 20;

export type SymbolCategory =
  | 'Sources & Power'
  | 'Passive'
  | 'Semiconductors'
  | 'ICs & Amplifiers'
  | 'Logic Gates'
  | 'Switches & Electromechanical'
  | 'Measurement & Connectors';

export type SvgPrimitive =
  | {
      type: 'path';
      d: string;
      strokeWidth?: number;
      fill?: 'none' | 'current' | 'bg';
      strokeDasharray?: string;
    }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      strokeWidth?: number;
      strokeDasharray?: string;
    }
  | {
      type: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      strokeWidth?: number;
      fill?: 'none' | 'current' | 'bg';
    }
  | {
      type: 'circle';
      cx: number;
      cy: number;
      r: number;
      strokeWidth?: number;
      fill?: 'none' | 'current' | 'bg';
    }
  | {
      type: 'polygon';
      points: string;
      strokeWidth?: number;
      fill?: 'none' | 'current' | 'bg';
    }
  | {
      type: 'text';
      x: number;
      y: number;
      text: string;
      fontSize?: number;
      anchor?: 'start' | 'middle' | 'end';
      weight?: 'normal' | 'bold';
    };

export interface PinDef {
  id: string;
  label?: string;
  x: number; // Must be a multiple of GRID_SIZE (20) for exact snapping
  y: number; // Must be a multiple of GRID_SIZE (20) for exact snapping
}

export interface ComponentSymbolDef {
  id: string;
  name: string;
  category: SymbolCategory;
  defaultPrefix: string;
  defaultValue: string;
  keywords: string[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
  pins: PinDef[];
  primitives: SvgPrimitive[];
  labelOffset?: { x: number; y: number };
}

export type RotationAngle = 0 | 90 | 180 | 270;

export interface PlacedComponent {
  id: string;
  symbolId: string;
  x: number;
  y: number;
  rotation: RotationAngle;
  flipX?: boolean;
  flipY?: boolean;
  reference: string;
  value: string;
  showReference: boolean;
  showValue: boolean;
  labelPosition: 'top' | 'bottom' | 'left' | 'right';
}

export interface Point {
  x: number;
  y: number;
}

export type WireStyle = 'solid' | 'dashed';

export interface Wire {
  id: string;
  points: Point[];
  color: string; // 'default' | hex string
  strokeWidth: number;
  style: WireStyle;
  netName?: string;
}

export interface TextAnnotation {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string; // 'default' | hex string
  bold?: boolean;
  align: 'start' | 'middle' | 'end';
}

export interface SchematicMeta {
  title: string;
  author: string;
  revision: string;
}

export interface SchematicDocument {
  meta: SchematicMeta;
  components: PlacedComponent[];
  wires: Wire[];
  annotations: TextAnnotation[];
}

export type ToolMode = 'select' | 'wire' | 'text' | 'pan' | 'place';

export type SelectionItem =
  | { kind: 'component'; id: string }
  | { kind: 'wire'; id: string }
  | { kind: 'annotation'; id: string };

export type BackgroundPattern = 'blank' | 'dots' | 'grid';

export interface ExportOptions {
  format: 'svg' | 'png';
  theme: 'light' | 'dark';
  includeBackground: boolean;
  backgroundPattern: BackgroundPattern;
  scale: 1 | 2 | 3 | 4;
  padding: number;
  includeTitleBlock: boolean;
  includePinDots: boolean;
}
