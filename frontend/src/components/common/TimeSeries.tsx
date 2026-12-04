import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTip } from './ChartTip';
import { CHART } from './status';
import { formatDateTime, formatTime, formatTimeS } from '@/utils/time';

export interface Series {
  key: string;
  name: string;
  color: string;
  unit?: string;
  type?: 'line' | 'area' | 'step';
  axis?: 'left' | 'right';
  dashed?: boolean;
}

interface Props {
  data: Record<string, number | null>[];
  series: Series[];
  height?: number;
  seconds?: boolean;
  multiDay?: boolean;
  yDomain?: [number | 'auto' | 'dataMin' | 'dataMax', number | 'auto' | 'dataMin' | 'dataMax'];
  rightDomain?: [number | 'auto', number | 'auto'];
  refLines?: { y: number; label: string; color?: string; axis?: 'left' | 'right' }[];
  bands?: { x1: number; x2: number; color: string }[];
  cursorX?: number;
  digits?: number;
}

export function TimeSeries({ data, series, height = 220, seconds, multiDay, yDomain, rightDomain, refLines = [], bands = [], cursorX, digits = 1 }: Props) {
  const unitMap = Object.fromEntries(series.map((s) => [s.key, s.unit ?? '']));
  const hasRight = series.some((s) => s.axis === 'right');
  const tick = (t: number) => (seconds ? formatTimeS(t) : multiDay ? formatDateTime(t) : formatTime(t));
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 6, right: hasRight ? 0 : 8, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tickFormatter={tick} tickLine={false} axisLine={false} minTickGap={50} />
          <YAxis yAxisId="left" tickLine={false} axisLine={false} domain={yDomain ?? ['auto', 'auto']} width={48} />
          {hasRight && <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} domain={rightDomain ?? ['auto', 'auto']} width={44} />}
          <Tooltip content={<ChartTip unit={unitMap} digits={digits} labelFormatter={(l) => (seconds ? formatTimeS(Number(l)) : formatDateTime(Number(l)))} />} />
          {bands.map((b, i) => <ReferenceArea key={i} yAxisId="left" x1={b.x1} x2={b.x2} fill={b.color} fillOpacity={0.09} ifOverflow="extendDomain" />)}
          {refLines.map((r) => <ReferenceLine key={r.label} yAxisId={r.axis ?? 'left'} y={r.y} stroke={r.color ?? CHART.red} strokeDasharray="4 4" label={{ value: r.label, position: 'insideTopRight', fontSize: 10.5, fill: r.color ?? CHART.red }} />)}
          {cursorX !== undefined && <ReferenceLine yAxisId="left" x={cursorX} stroke="#111827" strokeWidth={1.5} />}
          {series.map((s) =>
            s.type === 'area' ? (
              <Area key={s.key} yAxisId={s.axis ?? 'left'} dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.12} strokeWidth={1.8} dot={false} isAnimationActive={false} connectNulls={false} />
            ) : (
              <Line key={s.key} yAxisId={s.axis ?? 'left'} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={1.8} dot={false} type={s.type === 'step' ? 'stepAfter' : 'monotone'} isAnimationActive={false} strokeDasharray={s.dashed ? '4 3' : undefined} connectNulls={false} />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Insert nulls across data gaps so charts show missing data honestly instead of interpolating. */
export function withGaps<T extends { t: number }>(rows: T[], maxGapMs: number, blank: (t: number) => T): T[] {
  const out: T[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (i && rows[i].t - rows[i - 1].t > maxGapMs) out.push(blank(rows[i - 1].t + 1));
    out.push(rows[i]);
  }
  return out;
}
