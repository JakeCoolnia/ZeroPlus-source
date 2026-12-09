import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function niceStep(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const PAD = { l: 44, r: 12, t: 12, b: 26 };

/**
 * Long histories (thousands of speed results) are averaged into at most one point per ~3 px
 * of width, so the line stays readable and quick to draw.
 */
function thin(d: { x: string; y: number }[], max: number) {
  if (d.length <= max) return d;
  const size = d.length / max;
  const out: { x: string; y: number }[] = [];
  for (let i = 0; i < max; i++) {
    const a = Math.floor(i * size), b = Math.max(a + 1, Math.floor((i + 1) * size));
    const part = d.slice(a, b);
    out.push({ x: part[Math.floor(part.length / 2)].x, y: part.reduce((t, p) => t + p.y, 0) / part.length });
  }
  return out;
}

/** Single-series line + soft area, with crosshair tooltip. */
/** "Download speed: 24 readings, from 410 to 932 Mbps, latest 905 Mbps". */
function lineSummary(label: string | undefined, data: { y: number }[], format: (v: number) => string, unit?: string) {
  if (!data.length) return `${label ?? 'Chart'}: no data`;
  const ys = data.map((d) => d.y), u = unit ? ` ${unit}` : '';
  return `${label ?? 'Chart'}: ${data.length} readings, from ${format(Math.min(...ys))} to ${format(Math.max(...ys))}${u}, latest ${format(ys[ys.length - 1])}${u}`;
}

export function LineChart({ data: raw, height = 180, color = 'var(--series-1)', format = (v: number) => String(Math.round(v)), xLabel, unit, label }: {
  data: { x: string; y: number }[];
  /** What the chart shows, for screen readers (a summary of the values is added). */
  label?: string;
  height?: number;
  color?: string;
  format?: (v: number) => string;
  xLabel?: (x: string) => string;
  unit?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  // Stable gradient id (a random one changed on every hover re-render).
  const gid = `g${useId().replace(/:/g, '')}`;
  const data = useMemo(() => thin(raw, Math.max(60, Math.floor(width / 3))), [raw, width]);
  if (!data.length) return <div className="chart-empty">No data yet</div>;

  const minV = Math.min(...data.map((d) => d.y));
  const maxV = Math.max(...data.map((d) => d.y));
  const span = maxV - minV || Math.abs(maxV) || 1;
  const step = niceStep((span * 1.6) / 3);
  const lo = Math.max(0, Math.floor((minV - span * 0.3) / step) * step);
  const hi = Math.max(lo + step * 3, Math.ceil((maxV + span * 0.2) / step) * step);
  const iw = width - PAD.l - PAD.r;
  const ih = height - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => PAD.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.y).toFixed(1)}`).join('');
  const area = `${line}L${x(data.length - 1)},${PAD.t + ih}L${x(0)},${PAD.t + ih}Z`;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(t);
  const lbl = xLabel ?? ((s: string) => s);

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={lineSummary(label, raw, format, unit)}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} className="grid" />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" className="axis">{format(t)}</text>
          </g>
        ))}
        {[0, Math.floor((data.length - 1) / 2), data.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
          <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} className="axis">{lbl(data[i].x)}</text>
        ))}
        <path d={area} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} className="crosshair" />
            <circle cx={x(hover)} cy={y(data[hover].y)} r={5} fill={color} stroke="var(--panel)" strokeWidth={2} />
          </g>
        )}
        <rect x={PAD.l} y={PAD.t} width={iw} height={ih} fill="transparent"
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
            const rel = (e.clientX - r.left) / r.width;
            setHover(Math.max(0, Math.min(data.length - 1, Math.round(rel * (data.length - 1)))));
          }} />
      </svg>
      {hover != null && (
        <Tooltip x={x(hover)} y={y(data[hover].y)} width={width}>
          <div className="tt-title">{lbl(data[hover].x)}</div>
          <div className="tt-row"><span className="tt-swatch" style={{ background: color }} />{format(data[hover].y)}{unit ? ` ${unit}` : ''}</div>
        </Tooltip>
      )}
    </div>
  );
}

/** Stacked bars (same unit), 2px surface gap between segments, per-bar tooltip. */
export function StackedBars({ data, series, height = 220, format, xLabel, label }: {
  data: { x: string; values: number[] }[];
  label?: string;
  series: { name: string; color: string }[];
  height?: number;
  format: (v: number) => string;
  xLabel: (x: string, i: number) => string | null;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <div className="chart-empty">No data yet</div>;
  const totals = data.map((d) => d.values.reduce((a, b) => a + b, 0));
  const hi = niceMax(Math.max(...totals) * 1.05);
  const pad = { ...PAD, l: 56 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const slot = iw / data.length;
  const bw = Math.max(3, Math.min(28, slot * 0.62));
  const y = (v: number) => pad.t + ih - (v / hi) * ih;
  const ticks = [0, 1, 2, 3].map((i) => (hi * i) / 3);

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={`${label ?? 'Chart'}: ${series.map((s) => s.name).join(', ')} over ${data.length} periods`}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className="grid" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="axis">{format(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + slot * i + slot / 2;
          let acc = 0;
          const segs = d.values.map((v, si) => {
            const y0 = y(acc);
            acc += v;
            const y1 = y(acc);
            const top = si === d.values.length - 1 || d.values.slice(si + 1).every((n) => n === 0);
            const h = Math.max(0, y0 - y1 - (si > 0 ? 2 : 0));
            if (h <= 0) return null;
            const x0 = cx - bw / 2;
            const yy = y0 - h - (si > 0 ? 2 : 0);
            const r = top ? Math.min(4, h, bw / 2) : 0;
            const path = `M${x0},${yy + h}V${yy + r}Q${x0},${yy} ${x0 + r},${yy}H${x0 + bw - r}Q${x0 + bw},${yy} ${x0 + bw},${yy + r}V${yy + h}Z`;
            return <path key={si} d={path} fill={series[si].color} opacity={hover == null || hover === i ? 1 : 0.45} />;
          });
          const tick = xLabel(d.x, i);
          return (
            <g key={i}>
              {segs}
              {tick && <text x={cx} y={height - 6} textAnchor="middle" className="axis">{tick}</text>}
              <rect x={pad.l + slot * i} y={pad.t} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <Tooltip x={pad.l + slot * hover + slot / 2} y={y(totals[hover])} width={width}>
          <div className="tt-title">{xLabel(data[hover].x, -1)}</div>
          {series.map((s, si) => (
            <div key={s.name} className="tt-row"><span className="tt-swatch" style={{ background: s.color }} />{s.name}<b>{format(data[hover].values[si])}</b></div>
          ))}
          <div className="tt-row tt-total">Total<b>{format(totals[hover])}</b></div>
        </Tooltip>
      )}
    </div>
  );
}

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 80), width - 80);
  return <div className="tooltip" style={{ left, top: Math.max(0, y - 12) }}>{children}</div>;
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((i) => <span key={i.name}><i style={{ background: i.color }} />{i.name}</span>)}
    </div>
  );
}
