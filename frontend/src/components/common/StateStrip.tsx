import type { Telemetry } from '@/domain/types';
import { MIN, formatTime } from '@/utils/time';

export type StripState = 'moving' | 'stopped' | 'charging' | 'off' | 'nodata';
export const STRIP_COLORS: Record<StripState, string> = { moving: '#43A566', stopped: '#94A3B8', charging: '#4F7FF0', off: '#E2E8F0', nodata: 'repeating-linear-gradient(135deg,#FCA5A5,#FCA5A5 3px,#FEE2E2 3px,#FEE2E2 6px)' };
export const STRIP_LABELS: Record<StripState, string> = { moving: 'Moving', stopped: 'Operating, stopped', charging: 'Charging', off: 'Key off', nodata: 'No data received' };

export function classify(t: Telemetry, moveKmh = 1): StripState {
  if (t.chargeState === 'CHARGING' || t.chargeState === 'COMPLETE') return 'charging';
  if (t.vcuState === 'READY' || t.vcuState === 'DRIVE') return (t.speed ?? t.gpsSpeed) > moveKmh ? 'moving' : 'stopped';
  return 'off';
}

/** Merge minute samples into state segments, marking gaps > 2 min as "no data". */
export function segments(samples: Telemetry[], from: number, to: number, moveKmh = 1) {
  const segs: { s: StripState; a: number; b: number }[] = [];
  const push = (s: StripState, a: number, b: number) => {
    if (b <= a) return;
    const last = segs[segs.length - 1];
    if (last && last.s === s && Math.abs(last.b - a) < 1) last.b = b;
    else segs.push({ s, a, b });
  };
  let prevT = from;
  for (const x of samples) {
    if (x.t < from || x.t > to) continue;
    if (x.t - prevT > 2 * MIN) push('nodata', prevT, x.t - MIN);
    push(classify(x, moveKmh), Math.max(from, x.t - MIN), x.t);
    prevT = x.t;
  }
  if (to - prevT > 2 * MIN) push('nodata', prevT, to);
  return segs;
}

export function StateStrip({ samples, from, to, moveKmh, height = 20 }: { samples: Telemetry[]; from: number; to: number; moveKmh?: number; height?: number }) {
  const span = to - from;
  const segs = segments(samples, from, to, moveKmh);
  return (
    <div className="ev-strip" style={{ height, position: 'relative' }}>
      {segs.map((g, i) => (
        <div key={i} title={`${STRIP_LABELS[g.s]} · ${formatTime(g.a)}–${formatTime(g.b)}`} style={{ position: 'absolute', left: `${((g.a - from) / span) * 100}%`, width: `${((g.b - g.a) / span) * 100}%`, background: STRIP_COLORS[g.s], top: 0, bottom: 0 }} />
      ))}
    </div>
  );
}

export function StripLegend() {
  return (
    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--ev-text-muted)' }}>
      {(Object.keys(STRIP_LABELS) as StripState[]).map((s) => (
        <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 12, height: 10, borderRadius: 2, background: STRIP_COLORS[s], display: 'inline-block', border: '1px solid var(--ev-border)' }} />{STRIP_LABELS[s]}</span>
      ))}
    </div>
  );
}

export function HourAxis({ from, to, step = 3 }: { from: number; to: number; step?: number }) {
  const ticks: number[] = [];
  const h = 3600_000;
  for (let t = Math.ceil(from / (h * step)) * h * step; t <= to; t += h * step) ticks.push(t);
  return (
    <div style={{ position: 'relative', height: 16, fontSize: 10.5, color: 'var(--ev-text-faint)' }}>
      {ticks.map((t) => <span key={t} style={{ position: 'absolute', left: `${((t - from) / (to - from)) * 100}%`, transform: 'translateX(-50%)' }}>{formatTime(t)}</span>)}
    </div>
  );
}
