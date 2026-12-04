import type { Telemetry } from './types';

export type RuleSignal = 'soc' | 'battTmax' | 'motorTemp' | 'inverterTemp' | 'packV' | 'packI';
export const RULE_SIGNALS: { key: RuleSignal; label: string; unit: string; dir: 'below' | 'above' }[] = [
  { key: 'soc', label: 'Battery SOC', unit: '%', dir: 'below' },
  { key: 'battTmax', label: 'Battery max temperature', unit: '°C', dir: 'above' },
  { key: 'inverterTemp', label: 'Inverter temperature', unit: '°C', dir: 'above' },
  { key: 'motorTemp', label: 'Motor temperature', unit: '°C', dir: 'above' },
  { key: 'packV', label: 'Pack voltage', unit: 'V', dir: 'below' },
  { key: 'packI', label: 'Pack current', unit: 'A', dir: 'above' },
];

export interface BacktestEvent { vehicleId: string; start: number; end: number | null; peak: number }

/**
 * Replays a threshold rule with hysteresis over recorded samples.
 * trip: value crosses `threshold`; clear: value returns past `clear`; events shorter than minMinutes are discarded.
 */
export function backtest(samples: Telemetry[], key: RuleSignal, dir: 'below' | 'above', threshold: number, clear: number, minMinutes = 0): BacktestEvent[] {
  const out: BacktestEvent[] = [];
  let open: BacktestEvent | null = null;
  const tripped = (v: number) => (dir === 'below' ? v < threshold : v > threshold);
  const cleared = (v: number) => (dir === 'below' ? v >= clear : v <= clear);
  for (const s of samples) {
    const v = s[key] as number | null;
    if (v === null || v === undefined) continue;
    if (!open && tripped(v)) open = { vehicleId: s.vehicleId, start: s.t, end: null, peak: v };
    else if (open) {
      open.peak = dir === 'below' ? Math.min(open.peak, v) : Math.max(open.peak, v);
      if (cleared(v)) {
        open.end = s.t;
        if ((open.end - open.start) / 60_000 >= minMinutes) out.push(open);
        open = null;
      }
    }
  }
  if (open) out.push(open);
  return out;
}
