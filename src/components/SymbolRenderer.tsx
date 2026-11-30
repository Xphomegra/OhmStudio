import React from 'react';
import { ComponentSymbolDef, SvgPrimitive } from '../types/circuit';

interface SymbolRendererProps {
  symbol: ComponentSymbolDef;
  strokeColor?: string;
  bgColor?: string;
  showPinDots?: boolean;
  pinDotColor?: string;
}

function resolveFill(fill: 'none' | 'current' | 'bg' | undefined, strokeColor: string, bgColor: string) {
  if (fill === 'current') return strokeColor;
  if (fill === 'bg') return bgColor;
  return 'none';
}

export const SymbolPrimitives: React.FC<SymbolRendererProps> = ({
  symbol,
  strokeColor = 'currentColor',
  bgColor = '#ffffff',
  showPinDots = false,
  pinDotColor = '#2563eb',
}) => {
  const renderPrimitive = (prim: SvgPrimitive, idx: number) => {
    switch (prim.type) {
      case 'path':
        return (
          <path
            key={idx}
            d={prim.d}
            stroke={strokeColor}
            strokeWidth={prim.strokeWidth ?? 2}
            fill={resolveFill(prim.fill, strokeColor, bgColor)}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={prim.strokeDasharray}
          />
        );
      case 'line':
        return (
          <line
            key={idx}
            x1={prim.x1}
            y1={prim.y1}
            x2={prim.x2}
            y2={prim.y2}
            stroke={strokeColor}
            strokeWidth={prim.strokeWidth ?? 2}
            strokeLinecap="round"
            strokeDasharray={prim.strokeDasharray}
          />
        );
      case 'rect':
        return (
          <rect
            key={idx}
            x={prim.x}
            y={prim.y}
            width={prim.width}
            height={prim.height}
            rx={prim.rx ?? 0}
            stroke={strokeColor}
            strokeWidth={prim.strokeWidth ?? 2}
            fill={resolveFill(prim.fill, strokeColor, bgColor)}
            strokeLinejoin="round"
          />
        );
      case 'circle':
        return (
          <circle
            key={idx}
            cx={prim.cx}
            cy={prim.cy}
            r={prim.r}
            stroke={strokeColor}
            strokeWidth={prim.strokeWidth ?? 2}
            fill={resolveFill(prim.fill, strokeColor, bgColor)}
          />
        );
      case 'polygon':
        return (
          <polygon
            key={idx}
            points={prim.points}
            stroke={strokeColor}
            strokeWidth={prim.strokeWidth ?? 2}
            fill={resolveFill(prim.fill, strokeColor, bgColor)}
            strokeLinejoin="round"
          />
        );
      case 'text':
        return (
          <text
            key={idx}
            x={prim.x}
            y={prim.y}
            fill={strokeColor}
            fontSize={prim.fontSize ?? 10}
            fontWeight={prim.weight === 'bold' ? 600 : 500}
            textAnchor={prim.anchor ?? 'middle'}
            fontFamily="'IBM Plex Mono', monospace"
            style={{ userSelect: 'none' }}
          >
            {prim.text}
          </text>
        );
    }
  };

  return (
    <>
      {symbol.primitives.map((p, i) => renderPrimitive(p, i))}
      {showPinDots &&
        symbol.pins.map((pin) => (
          <circle
            key={pin.id}
            cx={pin.x}
            cy={pin.y}
            r={2.5}
            fill={pinDotColor}
            opacity={0.75}
          />
        ))}
    </>
  );
};
