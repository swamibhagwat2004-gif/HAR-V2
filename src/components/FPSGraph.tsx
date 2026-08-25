interface FPSGraphProps {
  values: number[];
}

export default function FPSGraph({ values }: FPSGraphProps) {
  const width = 320;
  const height = 120;
  const padding = 8;
  const safeValues = values.length > 0 ? values : [0];
  const maxValue = Math.max(30, ...safeValues);
  const minValue = Math.min(...safeValues, 0);
  const range = Math.max(1, maxValue - minValue);

  const points = safeValues.map((value, index) => {
    const x = padding + (index * (width - padding * 2)) / Math.max(1, safeValues.length - 1);
    const y = height - padding - ((value - minValue) / range) * (height - padding * 2);
    return `${x},${y}`;
  }).join(' ');

  return (
    <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-xl">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-lg font-semibold text-white">FPS Trend</h3>
        <span className="text-xs text-slate-400">Last {safeValues.length} frames</span>
      </div>

      <div className="rounded-lg bg-slate-900 p-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32" aria-label="FPS line graph">
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#334155" strokeWidth="1" />
          <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="#334155" strokeWidth="1" />
          <polyline fill="none" stroke="#22d3ee" strokeWidth="2.5" points={points} />
        </svg>
      </div>
    </div>
  );
}
