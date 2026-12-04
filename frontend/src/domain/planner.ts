/**
 * Shift Charging Planner (advisory). Uses only the SOC trend, so it works even
 * for vehicles without OEM capacity data:
 *   SOC drop rate = ΔSOC ÷ Δt over recent operating time (charging excluded)
 *   Hours to low-SOC threshold = (SOC − threshold) ÷ drop rate
 * Compared with the time left in the current shift. No charger control.
 */
import type { FleetRow } from '@/store/useFleet';
import { HOUR, MIN, istHour } from '@/utils/time';

export type PlanVerdict = 'CHARGE_NOW' | 'CHARGE_AT_BREAK' | 'OK' | 'CHARGING' | 'UNAVAILABLE';

export interface PlanRow {
  row: FleetRow;
  verdict: PlanVerdict;
  socRatePerHr: number | null;
  hoursToLow: number | null;
  shiftEnd: number;
  hoursLeft: number;
  marginHrs: number | null;
  reason: string;
  slot?: number;
}

export function shiftEndFor(siteId: string, type: string, now: number): number {
  const h = istHour(now);
  const bounds = siteId === 'site-a' ? [5.75, 13.75, 21.75] : type === 'Shuttle' ? [13, 22] : [13, 19.5];
  const next = bounds.find((b) => b > h + 1 / 60) ?? bounds[0] + 24;
  return now + (next - h) * HOUR;
}

export function planFor(rows: FleetRow[], now: number, lowSoc: number): PlanRow[] {
  const out: PlanRow[] = rows.map((row) => {
    const shiftEnd = shiftEndFor(row.vehicle.siteId, row.model.type, now);
    const hoursLeft = (shiftEnd - now) / HOUR;
    const base = { row, shiftEnd, hoursLeft, socRatePerHr: null, hoursToLow: null, marginHrs: null };
    if (row.freshness === 'OFFLINE') return { ...base, verdict: 'UNAVAILABLE', reason: 'Device offline – no current SOC' };
    const tel = row.tel;
    if (!tel || tel.soc === null) return { ...base, verdict: 'UNAVAILABLE', reason: 'No SOC signal' };
    if (tel.chargeState === 'CHARGING') return { ...base, verdict: 'CHARGING', reason: 'Currently charging' };
    if (tel.vcuState === 'OFF' && row.vehicle.scenario === 'maintenance') return { ...base, verdict: 'UNAVAILABLE', reason: 'Key-off in workshop' };
    // SOC drop rate over the last 2 h of non-charging samples
    const recent = row.rt.detail.filter((x) => x.t >= now - 2 * HOUR && x.chargeState !== 'CHARGING' && x.chargeState !== 'COMPLETE' && x.soc !== null);
    let drop = 0, mins = 0;
    for (let i = 1; i < recent.length; i++) {
      const gap = (recent[i].t - recent[i - 1].t) / MIN;
      if (gap > 3) continue;
      drop += Math.max(0, recent[i - 1].soc! - recent[i].soc!);
      mins += gap;
    }
    if (mins < 30 || drop < 0.5) return { ...base, verdict: 'OK', reason: 'Not enough recent operation to project – SOC stable' };
    const rate = drop / (mins / 60);
    const hoursToLow = Math.max(0, (tel.soc - lowSoc) / rate);
    const margin = hoursToLow - hoursLeft;
    const verdict: PlanVerdict = hoursToLow < 0.75 ? 'CHARGE_NOW' : margin < 0 ? 'CHARGE_AT_BREAK' : 'OK';
    const reason = verdict === 'CHARGE_NOW' ? `Reaches ${lowSoc}% in ~${Math.round(hoursToLow * 60)} min` : verdict === 'CHARGE_AT_BREAK' ? `Short by ~${Math.round(-margin * 60)} min before shift end` : `~${hoursToLow.toFixed(1)} h of operation left vs ${hoursLeft.toFixed(1)} h of shift`;
    return { ...base, verdict, socRatePerHr: rate, hoursToLow, marginHrs: margin, reason };
  });
  // suggested queue: most urgent first
  const order: PlanVerdict[] = ['CHARGE_NOW', 'CHARGE_AT_BREAK'];
  out.filter((p) => order.includes(p.verdict)).sort((a, b) => (a.hoursToLow ?? 0) - (b.hoursToLow ?? 0)).forEach((p, i) => (p.slot = i + 1));
  return out.sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99) || (a.hoursToLow ?? 99) - (b.hoursToLow ?? 99));
}
