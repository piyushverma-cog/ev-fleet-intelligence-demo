import { describe, it, expect } from 'vitest';
import { FleetEngine } from '@/sim/engine';

describe('FleetEngine demo history', () => {
  it('builds a coherent 14-day history', () => {
    const t = performance.now();
    const e = new FleetEngine(Date.UTC(2026, 11, 4, 5, 30));
    const ms = performance.now() - t;
    const byV = (id: string) => e.rt.find((r) => r.vehicle.id === id)!;
    const summary = e.rt.map((r) => {
      const days = [...e.daily.values()].filter((d) => d.vehicleId === r.vehicle.id);
      const dist = days.reduce((a, d) => a + d.distanceKm, 0);
      const en = days.reduce((a, d) => a + d.energyOutKwh, 0);
      return `${r.vehicle.id} ${r.st.mode.padEnd(15)} soc=${r.st.soc.toFixed(1)} km=${dist.toFixed(0)} kWh/km=${(en / dist).toFixed(2)} trips=${e.trips.filter((x) => x.vehicleId === r.vehicle.id).length} sess=${e.sessions.filter((x) => x.vehicleId === r.vehicle.id).length} invT=${r.st.invT.toFixed(0)} live=${!!r.live}`;
    });
    console.log(`init ${ms.toFixed(0)} ms\n` + summary.join('\n'));
    console.log('alerts', e.alerts.length, 'active', e.alerts.filter((a) => a.state === 'ACTIVE').map((a) => `${a.vehicleId}:${a.kind}:${a.title}`));
    console.log('dtcs', e.dtcs.map((d) => `${d.vehicleId}:${d.def.key}x${d.occurrences}${d.active ? '*' : ''}`).join(' '));
    console.log('interrupted', e.sessions.filter((s) => s.status === 'INTERRUPTED').map((s) => `${s.vehicleId}:${s.faultKey}`));
    console.log('anomalies', e.alerts.filter((a) => a.kind === 'ENERGY_ANOMALY').map((a) => `${a.vehicleId}: ${a.detail}`));
    expect(e.trips.length).toBeGreaterThan(100);
    expect(byV('EV-10').live).toBeNull();
    const before = e.simTime;
    e.tick(before + 125_000);
    expect(e.simTime).toBe(before + 125_000);
  });
});
