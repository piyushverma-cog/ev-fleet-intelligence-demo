/**
 * Transparent calculations (brief §4.3, §7, §9). Every derived number is
 * returned as a Metric that carries its source tag, formula, inputs, window
 * and data coverage, so the UI can show "how this was calculated".
 */
import type { DailyStats, FleetStatus, Freshness, Source, Telemetry } from './types';
import type { FleetEngine, VehicleRuntime } from '@/sim/engine';
import type { Thresholds } from '@/config/thresholds';
import { HOUR, MIN, istDayKey, formatDuration } from '@/utils/time';
import { fmtNum } from '@/utils/format';

export interface MetricInput { label: string; value: string; source: Source }

export interface Metric {
  label: string;
  value: number | null;
  unit?: string;
  digits?: number;
  source: Source;
  estimate?: boolean;
  formula?: string;
  basis?: string;
  inputs?: MetricInput[];
  window?: string;
  coverage?: number;
  confidence?: 'High' | 'Medium' | 'Low';
  note?: string;
  unavailableReason?: string;
}

export const NA_REASON_MAPPING = 'Pending OEM signal mapping';
export const NA_REASON_VEHICLE = 'Not available from vehicle';

export function canMetric(label: string, value: number | null | undefined, unit: string, digits = 1, note?: string): Metric {
  if (value === null || value === undefined) return { label, value: null, unit, source: 'NA', unavailableReason: NA_REASON_VEHICLE };
  return { label, value, unit, digits, source: 'CAN', note };
}

export function naMetric(label: string, reason: string, unit?: string): Metric {
  return { label, value: null, unit, source: 'NA', unavailableReason: reason };
}

// ---------------------------------------------------------------- status
export function freshnessOf(r: VehicleRuntime, now: number, th: Thresholds): Freshness {
  if (!r.lastSeen) return 'OFFLINE';
  const age = now - r.lastSeen;
  if (age > th.offlineMinutes * MIN) return 'OFFLINE';
  if (age > th.delayedMinutes * MIN) return 'DELAYED';
  return 'LIVE';
}

export function lastKnown(r: VehicleRuntime): Telemetry | null {
  return r.live ?? r.prevRx;
}

export function statusOf(r: VehicleRuntime, now: number, th: Thresholds): FleetStatus {
  const f = freshnessOf(r, now, th);
  if (f === 'OFFLINE') return 'OFFLINE';
  const tel = lastKnown(r);
  if (!tel || tel.vcuState === null) return 'UNKNOWN';
  if (tel.activeDtcs.length) return 'FAULT';
  if (tel.chargeState === 'CHARGING' || tel.chargeState === 'COMPLETE' || tel.vcuState === 'CHARGING') return 'CHARGING';
  if (tel.vcuState === 'READY' || tel.vcuState === 'DRIVE') return (tel.speed ?? tel.gpsSpeed) > th.movingSpeedKmh ? 'RUNNING' : 'STOPPED';
  return 'STOPPED';
}

/** Visible 1 s samples: what the platform has actually received. */
export function visibleRing(r: VehicleRuntime): Telemetry[] {
  return r.ring.filter((x) => x.t <= r.lastSeen);
}

// ---------------------------------------------------------------- energy over a window of minute samples
export interface WindowEnergy { distanceKm: number; energyKwh: number; regenKwh: number; validMin: number; totalMin: number; basis: string; distanceBasis: string }

export function windowEnergy(samples: Telemetry[], from: number, to: number, includeCharging = false): WindowEnergy {
  let distanceKm = 0, energyKwh = 0, regenKwh = 0, validMin = 0, totalMin = 0;
  let basis = '—', distanceBasis = '—';
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (b.t <= from || b.t > to) continue;
    const gap = (b.t - a.t) / MIN;
    if (!includeCharging && (b.chargeState === 'CHARGING' || b.chargeState === 'COMPLETE')) continue;
    totalMin += gap;
    if (a.odometer !== null && b.odometer !== null) { distanceKm += Math.max(0, b.odometer - a.odometer); distanceBasis = 'Δ VCU odometer (CAN)'; }
    if (a.cumDischarge !== null && b.cumDischarge !== null) {
      energyKwh += Math.max(0, b.cumDischarge - a.cumDischarge);
      validMin += gap;
      basis = 'Δ BMS cumulative discharge counter (CAN)';
    } else if (gap <= 2 && b.powerKw !== null) {
      energyKwh += (Math.max(0, b.powerKw) * gap) / 60;
      validMin += gap;
      basis = '∫ pack V × I dt over 1-min samples (calculated)';
    }
    if (a.cumRegen !== null && b.cumRegen !== null) regenKwh += Math.max(0, b.cumRegen - a.cumRegen);
    else if (gap <= 2 && b.powerKw !== null && b.powerKw < 0 && (b.speed ?? 0) > 1) regenKwh += (-b.powerKw * gap) / 60;
  }
  return { distanceKm, energyKwh, regenKwh, validMin, totalMin, basis, distanceBasis };
}

// ---------------------------------------------------------------- range estimate
export function rangeEstimate(r: VehicleRuntime, now: number, th: Thresholds): Metric {
  const tel = lastKnown(r);
  const label = 'Est. range';
  if (!tel) return naMetric(label, 'No telemetry received');
  let remaining: number | null = null;
  let remainingInput: MetricInput;
  if (tel.energyRemaining !== null) {
    remaining = tel.energyRemaining;
    remainingInput = { label: 'Remaining usable energy (BMS)', value: `${fmtNum(remaining)} kWh`, source: 'CAN' };
  } else if (r.model.usableKwh !== null && tel.soc !== null) {
    remaining = (tel.soc / 100) * r.model.usableKwh;
    remainingInput = { label: 'SOC × OEM-confirmed usable energy', value: `${fmtNum(remaining)} kWh`, source: 'CALC' };
  } else {
    return naMetric(label, 'Requires BMS remaining-energy signal or OEM-confirmed usable capacity – nominal capacity is not used (brief §4.2)', 'km');
  }
  const win = th.rangeWindowHours * HOUR;
  const w = windowEnergy(r.detail, now - win, now);
  const coverage = w.totalMin ? (w.validMin / w.totalMin) * 100 : 0;
  if (w.distanceKm < 3 || w.energyKwh <= 0) {
    return { ...naMetric(label, `Insufficient recent driving in the last ${th.rangeWindowHours} h window (${fmtNum(w.distanceKm)} km) to estimate consumption`, 'km'), estimate: true };
  }
  const intensity = w.energyKwh / w.distanceKm;
  const range = remaining / intensity;
  const confidence = w.distanceKm >= 15 && coverage >= 90 ? 'High' : w.distanceKm >= 6 && coverage >= 75 ? 'Medium' : 'Low';
  return {
    label, value: range, unit: 'km', digits: 0, source: 'CALC', estimate: true,
    formula: 'Remaining usable energy ÷ recent energy intensity (kWh/km)',
    inputs: [
      remainingInput!,
      { label: `Energy used, last ${th.rangeWindowHours} h (excl. charging)`, value: `${fmtNum(w.energyKwh, 2)} kWh`, source: w.basis.includes('CAN') ? 'CAN' : 'CALC' },
      { label: `Distance, last ${th.rangeWindowHours} h`, value: `${fmtNum(w.distanceKm, 2)} km`, source: 'CAN' },
      { label: 'Recent energy intensity', value: `${fmtNum(intensity, 2)} kWh/km`, source: 'CALC' },
    ],
    basis: w.basis,
    window: `Rolling ${th.rangeWindowHours} h operating window`,
    coverage, confidence,
    note: 'Estimate only – depends on route, payload and duty cycle. Not a guarantee.',
  };
}

export function efficiencyMetric(distanceKm: number, energyKwh: number, basis: string, window: string, coverage: number): Metric {
  const label = 'Energy efficiency';
  if (distanceKm <= 0.5 || energyKwh <= 0.1 || coverage < 80) {
    return naMetric(label, coverage < 80 ? `Suppressed: energy data coverage ${fmtNum(coverage, 0)}% is below 80%` : 'Suppressed: distance or energy too small for the period', 'km/kWh');
  }
  return {
    label, value: distanceKm / energyKwh, unit: 'km/kWh', digits: 2, source: 'CALC', formula: 'Distance ÷ energy consumed (same period, same vehicles)',
    inputs: [
      { label: 'Distance', value: `${fmtNum(distanceKm, 1)} km`, source: 'CAN' },
      { label: 'Energy consumed', value: `${fmtNum(energyKwh, 1)} kWh`, source: basis.includes('CAN') ? 'CAN' : 'CALC' },
    ],
    basis, window, coverage,
  };
}

export function timeToTarget(r: VehicleRuntime, target: number): Metric {
  const tel = lastKnown(r);
  const label = `Est. time to ${target}% SOC`;
  if (!tel || tel.chargeState !== 'CHARGING') return naMetric(label, 'Vehicle is not charging');
  if (tel.soc === null || tel.chargeKw === null) return naMetric(label, 'Needs SOC and charging power signals');
  const energyBase = r.model.usableKwh;
  if (energyBase === null) return naMetric(label, 'Needs OEM-confirmed usable capacity');
  if (tel.soc >= target) return { label, value: 0, unit: 'min', source: 'CALC', estimate: true };
  // simple CC/taper model: full power to 80 %, linear taper above
  let soc = tel.soc, mins = 0;
  while (soc < target && mins < 1000) {
    const kw = tel.chargeKw * (soc < 80 ? 1 : Math.max(0.12, 1 - (soc - 80) / 22)) / (tel.soc < 80 ? 1 : Math.max(0.12, 1 - (tel.soc - 80) / 22));
    soc += ((kw / 60) / energyBase) * 100;
    mins++;
  }
  return {
    label, value: mins, unit: 'min', digits: 0, source: 'CALC', estimate: true,
    formula: 'Remaining energy to target ÷ current charging power, with taper above 80 % SOC',
    inputs: [
      { label: 'Current SOC', value: `${fmtNum(tel.soc)} %`, source: 'CAN' },
      { label: 'Charging power (V × I)', value: `${fmtNum(tel.chargeKw)} kW`, source: 'CALC' },
      { label: 'OEM usable capacity', value: `${energyBase} kWh`, source: 'CALC' },
    ],
    note: `Estimate – about ${formatDuration(mins * MIN)}. Actual charger behaviour may differ.`,
  };
}

// ---------------------------------------------------------------- daily aggregation
export function dailyFor(engine: FleetEngine, vehicleIds: string[], days: string[]): DailyStats[] {
  const out: DailyStats[] = [];
  for (const v of vehicleIds) for (const d of days) { const x = engine.daily.get(`${v}|${d}`); if (x) out.push(x); }
  return out;
}

export function dayKeys(endT: number, n: number): string[] {
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i--) keys.push(istDayKey(endT - i * 86_400_000));
  return keys;
}

export interface FleetTotals {
  distanceKm: number; energyKwh: number; regenKwh: number; stationaryKwh: number; chargedKwh: number;
  eligibleVehicles: number; efficiency: Metric; utilisationPct: number; availabilityPct: number;
  minutes: DailyStats['minutes']; expected: number; received: number;
}

export function fleetTotals(rows: DailyStats[], windowLabel: string): FleetTotals {
  const minutes = { operating: 0, moving: 0, stopped: 0, charging: 0, off: 0, noData: 0 };
  let distanceKm = 0, energyKwh = 0, regenKwh = 0, stationaryKwh = 0, chargedKwh = 0, expected = 0, received = 0;
  let eDist = 0, eEnergy = 0;
  const eligible = new Set<string>();
  for (const d of rows) {
    distanceKm += d.distanceKm; energyKwh += d.energyOutKwh; regenKwh += d.regenKwh; stationaryKwh += d.stationaryKwh; chargedKwh += d.energyInKwh;
    expected += d.expected; received += d.received;
    (Object.keys(minutes) as (keyof typeof minutes)[]).forEach((k) => (minutes[k] += d.minutes[k]));
    // efficiency: only vehicle-days where both distance & energy are valid (do not average ratios)
    if (d.energyCoverage >= 90 && d.distanceKm > 0) { eDist += d.distanceKm; eEnergy += d.energyOutKwh; eligible.add(d.vehicleId); }
  }
  const eff = efficiencyMetric(eDist, eEnergy, 'Σ per-vehicle energy (CAN counters or V×I integration)', windowLabel, 100);
  eff.formula = 'Σ distance ÷ Σ energy over eligible vehicle-days (ratios are never averaged)';
  eff.inputs = [
    { label: 'Σ distance (eligible)', value: `${fmtNum(eDist, 0)} km`, source: 'CAN' },
    { label: 'Σ energy (eligible)', value: `${fmtNum(eEnergy, 0)} kWh`, source: 'CALC' },
    { label: 'Eligible vehicles', value: `${eligible.size}`, source: 'CALC' },
  ];
  eff.note = 'Vehicle-days with energy coverage below 90 % are excluded.';
  return {
    distanceKm, energyKwh, regenKwh, stationaryKwh, chargedKwh, eligibleVehicles: eligible.size, efficiency: eff,
    utilisationPct: expected ? (minutes.operating / expected) * 100 : 0,
    availabilityPct: expected ? (received / expected) * 100 : 0,
    minutes, expected, received,
  };
}
