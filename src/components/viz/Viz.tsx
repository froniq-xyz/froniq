/*
 * Small SVG charts in the reference's dashboard style: ring gauges, semicircle gauges, bar charts and a sparkline. They render
 * their final state on the server; under html.motion an ancestor with [data-draw] hides the drawn part until it scrolls into view
 * (globals.css), so without JavaScript every value is visible.
 */

export function Ring({ value, size = 46, stroke = 5, color = "var(--acc)", label }: { value: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg className="gauge" width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ "--len": len } as React.CSSProperties} aria-hidden="true">
        <circle className="bg" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="fg"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          stroke={color}
          strokeDasharray={len}
          strokeDashoffset={len * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
      {label ? <span className="num absolute text-[10.5px] font-semibold">{label}</span> : null}
    </span>
  );
}

export function Semi({ value, width = 120, stroke = 14, label }: { value: number; width?: number; stroke?: number; label?: string }) {
  const r = (width - stroke) / 2;
  const len = Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const h = width / 2 + stroke / 2;
  const tip = Math.PI * (1 - v);
  return (
    <span className="relative inline-block shrink-0" style={{ width, height: h }}>
      <svg className="gauge" width={width} height={h} viewBox={`0 0 ${width} ${h}`} style={{ "--len": len } as React.CSSProperties} aria-hidden="true">
        <path className="bg" d={`M ${stroke / 2} ${width / 2} A ${r} ${r} 0 0 1 ${width - stroke / 2} ${width / 2}`} strokeWidth={stroke} fill="none" />
        <path
          className="fg"
          d={`M ${stroke / 2} ${width / 2} A ${r} ${r} 0 0 1 ${width - stroke / 2} ${width / 2}`}
          strokeWidth={stroke}
          stroke="url(#fq-semi)"
          fill="none"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - v)}
          strokeLinecap="butt"
        />
        <line x1={width / 2 + Math.cos(tip) * (r - stroke)} y1={width / 2 - Math.sin(tip) * (r - stroke)} x2={width / 2 + Math.cos(tip) * (r + stroke / 2)} y2={width / 2 - Math.sin(tip) * (r + stroke / 2)} stroke="#fff" strokeWidth="2" />
        <defs>
          <linearGradient id="fq-semi" x1="0" x2="1">
            <stop offset="0" stopColor="#0b6b33" />
            <stop offset="1" stopColor="#2bd476" />
          </linearGradient>
        </defs>
      </svg>
      {label ? <span className="num absolute inset-x-0 bottom-1 text-center text-[12px] font-semibold">{label}</span> : null}
    </span>
  );
}

/** Vertical bars with a baseline; values 0..1 of the chart height. */
export function Bars({ values, labels, height = 110, gap = 10, highlight = -1 }: { values: number[]; labels?: string[]; height?: number; gap?: number; highlight?: number }) {
  const n = values.length;
  const w = 22;
  const width = n * w + (n - 1) * gap;
  const base = height - 16;
  return (
    <svg className="bars block w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ maxHeight: height }} aria-hidden="true">
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1="0" x2={width} y1={base - g * (base - 4)} y2={base - g * (base - 4)} stroke="rgba(255,255,255,0.05)" />
      ))}
      {values.map((v, i) => {
        const bh = Math.max(2, Math.min(1, v) * (base - 4));
        return (
          <g key={i}>
            <rect x={i * (w + gap) + 6} y={base - bh} width={w - 12} height={bh} rx="3" fill={i === highlight ? "#2bd476" : "url(#fq-bar)"} style={{ "--base": `${base}px`, transitionDelay: `${i * 70}ms` } as React.CSSProperties} />
            {labels ? (
              <text x={i * (w + gap) + w / 2} y={height - 3} textAnchor="middle" fontSize="8" fill="#6f7772" fontFamily="var(--font-mono)">
                {labels[i]}
              </text>
            ) : null}
          </g>
        );
      })}
      <defs>
        <linearGradient id="fq-bar" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#2bd476" />
          <stop offset="1" stopColor="#0b5e2e" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** A line through 0..1 values. */
export function Spark({ values, height = 60 }: { values: number[]; height?: number }) {
  const width = 240;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * width},${height - 4 - v * (height - 8)}`).join(" ");
  return (
    <svg className="block w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
      <polyline className="spark" points={pts} fill="none" stroke="var(--acc)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
