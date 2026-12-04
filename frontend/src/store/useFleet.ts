import { useMemo } from 'react';
import type { FleetStatus, Freshness, Site, Telemetry, Vehicle, VehicleModel } from '@/domain/types';
import type { VehicleRuntime } from '@/sim/engine';
import { freshnessOf, lastKnown, rangeEstimate, statusOf, type Metric } from '@/domain/calc';
import { useThresholds } from '@/config/thresholds';
import { useEngine } from './engineStore';
import { useScopedVehicles } from './scope';
import { SITE_BY_ID, modelOf } from '@/sim/catalog';

export interface FleetRow {
  vehicle: Vehicle;
  model: VehicleModel;
  site: Site;
  rt: VehicleRuntime;
  tel: Telemetry | null;
  status: FleetStatus;
  freshness: Freshness;
  lastSeen: number;
  activeAlerts: number;
  range: Metric;
}

/** Live per-vehicle snapshot for the selected site scope (re-computed every tick). */
export function useFleet() {
  const { engine, now } = useEngine();
  const th = useThresholds((s) => s.thresholds);
  const { vehicles, siteId, sites } = useScopedVehicles();
  const rows: FleetRow[] = useMemo(() => vehicles.map((v) => {
    const rt = engine.runtime(v.id);
    return {
      vehicle: v, model: modelOf(v), site: SITE_BY_ID[v.siteId], rt,
      tel: lastKnown(rt), status: statusOf(rt, now, th), freshness: freshnessOf(rt, now, th),
      lastSeen: rt.lastSeen || rt.prevRx?.t || 0,
      activeAlerts: engine.alerts.filter((a) => a.vehicleId === v.id && a.state === 'ACTIVE').length,
      range: rangeEstimate(rt, now, th),
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [engine, now, th, vehicles, engine.version]);
  return { rows, engine, now, th, siteId, sites };
}
