import React from 'react';

interface LinePoint {
  label: string;
  value: number;
  sublabel?: string;
}

export const EditorialLineChart: React.FC<{
  points: LinePoint[];
  accentColor: string;
  maxValue?: number;
  unit?: string;
}> = ({ points, accentColor, maxValue = 100, unit = '分' }) => {
  if (points.length === 0) return null;

  const width = 560;
  const height = 210;
  const padLeft = 36;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const clamped = Math.max(0, Math.min(maxValue, pt.value));
    const y = padTop + plotH - (clamped / maxValue) * plotH;
    return { ...pt, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const gridTicks = [0, 25, 50, 75, 100].filter((v) => v <= maxValue);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[320px]"
        role="img"
        aria-label="歷次作文分數趨勢圖"
      >
        {gridTicks.map((tick) => {
          const y = padTop + plotH - (tick / maxValue) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#E5E4DF"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#71717A"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={accentColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {coords.map((c, idx) => (
          <g key={idx}>
            <circle
              cx={c.x}
              cy={c.y}
              r="4.5"
              fill="#FFFFFF"
              stroke={accentColor}
              strokeWidth="2.5"
            />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="600"
              fill="#18181B"
            >
              {c.value}
              {unit}
            </text>
            <text
              x={c.x}
              y={height - 12}
              textAnchor="middle"
              fontSize="10"
              fill="#71717A"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

interface RadarAxis {
  label: string;
  value: number; // 0..100
  baseline?: number; // optional earlier comparison
}

export const EditorialRadarChart: React.FC<{
  axes: RadarAxis[];
  accentColor: string;
}> = ({ axes, accentColor }) => {
  if (axes.length < 3) return null;
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 92;

  const pointAt = (index: number, pct: number) => {
    const angle = (Math.PI * 2 * index) / axes.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, pct)) / 100) * radius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const currentPoly = axes
    .map((a, i) => {
      const p = pointAt(i, a.value);
      return `${p.x},${p.y}`;
    })
    .join(' ');

  const hasBaseline = axes.some((a) => typeof a.baseline === 'number');
  const baselinePoly = hasBaseline
    ? axes
        .map((a, i) => {
          const p = pointAt(i, a.baseline ?? 0);
          return `${p.x},${p.y}`;
        })
        .join(' ')
    : '';

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-full max-w-[280px] mx-auto h-auto"
      role="img"
      aria-label="六向度能力分析雷達圖"
    >
      {[25, 50, 75, 100].map((level) => {
        const ring = axes
          .map((_, i) => {
            const p = pointAt(i, level);
            return `${p.x},${p.y}`;
          })
          .join(' ');
        return (
          <polygon
            key={level}
            points={ring}
            fill="none"
            stroke="#E5E4DF"
            strokeWidth="1"
          />
        );
      })}

      {axes.map((axis, i) => {
        const edge = pointAt(i, 100);
        const labelPos = pointAt(i, 123);
        return (
          <g key={axis.label}>
            <line
              x1={cx}
              y1={cy}
              x2={edge.x}
              y2={edge.y}
              stroke="#E5E4DF"
              strokeWidth="1"
            />
            <text
              x={labelPos.x}
              y={labelPos.y + 3}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="500"
              fill="#3F3F46"
            >
              {axis.label}
            </text>
          </g>
        );
      })}

      {hasBaseline && (
        <polygon
          points={baselinePoly}
          fill="#A1A1AA"
          fillOpacity="0.14"
          stroke="#71717A"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
      )}

      <polygon
        points={currentPoly}
        fill={accentColor}
        fillOpacity="0.18"
        stroke={accentColor}
        strokeWidth="2.2"
      />

      {axes.map((a, i) => {
        const p = pointAt(i, a.value);
        return <circle key={i} cx={p.x} cy={p.y} r="3.2" fill={accentColor} />;
      })}
    </svg>
  );
};
