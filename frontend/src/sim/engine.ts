/**
 * DEMO DATA ENGINE
 *
 * Simulates the fleet for the last 14 days (1-minute resolution) and then
 * keeps running live at 1 Hz. Its output passes through each model's signal
 * map, so unexposed signals are null exactly as they would be from a real
 * vehicle, and through a "backend" recorder that derives trips, charging
 * sessions, faults, alerts, geofence visits and data-availability stats
 * from the decoded telemetry only (never from hidden ground truth).
 */
import type {
  AlertKind, AlertRecord, ChargingSession, DailyStats, DtcRecord, DtcSeverity, FenceVisit, Telemetry, Trip, Vehicle, VehicleModel, VcuState, ChargingState, Site, SignalKey,
} from '@/domain/types';
import { SITE_BY_ID, VEHICLES, modelOf, routeOf } from './catalog';
import { DTCS, dtcCode, dtcDescription } from './dtc';
import { ambientAt, chargeTarget, initState, routeGeom, step, type PhysState, type RouteGeom, type StepContext } from './physics';
import { between, hashString, mulberry32, type Rng } from './rng';
import { DAY, HOUR, MIN, istDayKey, istHour, istHourKey } from '@/utils/time';
import { haversineM, pointInPolygon } from '@/utils/geo';
import { getThresholds } from '@/config/thresholds';
import { median } from '@/utils/format';

export const HISTORY_DAYS = 14;
const DETAIL_KEEP = 48 * HOUR;
const RING_KEEP = 300;

interface TripAcc { start: number; startTel: Telemetry; gps: number; energy: number; energyValid: boolean; regen: number; maxSpeed: number; startFence: string | null; n: number; nValid: number; basis: string }
interface SessionAcc { start: number; socStart: number | null; energy: number; peak: number; sumKw: number; n: number; basis: string; bay: string }

export interface VehicleRuntime {
  vehicle: Vehicle;
  model: VehicleModel;
  site: Site;
  geom: RouteGeom;
  st: PhysState;
  rng: Rng;
  dropRng: Rng;
  slot: number;
  live: Telemetry | null;
  lastSeen: number;
  ring: Telemetry[];
  detail: Telemetry[];
  minuteP: { sum: number; n: number };
  prevRx: Telemetry | null;
  openTrip: TripAcc | null;
  openSession: SessionAcc | null;
  fenceNow: string | null;
  openVisit: FenceVisit | null;
  dtcOpen: Map<string, DtcRecord>;
  physDtc: Set<string>;
  windows: { key: string; start: number; end: number }[];
  interrupts: { after: number; key: string; used: boolean }[];
  openAlerts: Record<string, AlertRecord>;
  pendingSnapshots: { rec: DtcRecord; left: number }[];
  eValid: Map<string, number>;
}

const isCharging = (t: Telemetry) => t.chargeState === 'CHARGING';

export class FleetEngine {
  readonly t0: number; // when the demo was started (history ends here)
  readonly start: number;
  simTime: number;
  version = 0;
  rt: VehicleRuntime[] = [];
  trips: Trip[] = [];
  sessions: ChargingSession[] = [];
  dtcs: DtcRecord[] = [];
  occurrences: { dtcId: string; start: number; end: number | null }[] = [];
  alerts: AlertRecord[] = [];
  visits: FenceVisit[] = [];
  daily = new Map<string, DailyStats>();
  hourly = new Map<string, { expected: number; received: number }>();
  private seq = 0;
  private lastDayKey = '';

  constructor(now: number) {
    this.t0 = Math.floor(now / MIN) * MIN;
    this.start = this.t0 - HISTORY_DAYS * DAY;
    this.simTime = this.start;
    VEHICLES.forEach((v, i) => this.rt.push(this.makeRuntime(v, i)));
    this.runHistory();
  }

  // ------------------------------------------------------------------ setup
  private makeRuntime(vehicle: Vehicle, slot: number): VehicleRuntime {
    const model = modelOf(vehicle);
    const geom = routeGeom(routeOf(vehicle));
    const rng = mulberry32(hashString(vehicle.id + ':phys'));
    const dropRng = mulberry32(hashString(vehicle.id + ':drop'));
    const st = initState(vehicle, model, geom, rng, ambientAt(istHour(this.start)));
    const t0 = this.t0;
    const windows: VehicleRuntime['windows'] = [];
    const interrupts: VehicleRuntime['interrupts'] = [];
    const w = (key: string, startAgo: number, durMin: number) => windows.push({ key, start: t0 - startAgo, end: t0 - startAgo + durMin * MIN });
    const evRng = mulberry32(hashString(vehicle.id + ':events'));
    switch (vehicle.id) {
      case 'EV-01': w('VCU_BMS_TIMEOUT', 8 * DAY + 3 * HOUR, 3); break;
      case 'EV-02': interrupts.push({ after: t0 - 2 * DAY + 3 * HOUR, key: 'CHG_OT', used: false }); w('BMS_CELL_T_HIGH', 9 * DAY + 5 * HOUR, 22); break;
      case 'EV-03': w('BMS_ISO_LOW', DAY + 4 * HOUR, 125); break;
      case 'EV-06': w('MCU_RESOLVER', 5 * DAY + 2 * HOUR, 12); interrupts.push({ after: t0 - 7 * HOUR, key: 'CHG_CONNECTOR', used: false }); break;
      case 'EV-07':
        for (let i = 0; i < 6; i++) w('VCU_UNMAPPED', between(evRng, 1, 13) * DAY, between(evRng, 2, 6));
        w('VCU_UNMAPPED', 26 * MIN, 4);
        break;
      case 'EV-09': interrupts.push({ after: t0 - DAY - 2 * HOUR, key: 'OBC_AC_UV', used: false }); break;
      case 'EV-11': w('BMS_CELL_T_HIGH', 6 * DAY + 7 * HOUR, 18); break;
      case 'EV-12': interrupts.push({ after: t0 - 4 * DAY, key: 'CHG_CONNECTOR', used: false }); break;
    }
    return {
      vehicle, model, site: SITE_BY_ID[vehicle.siteId], geom, st, rng, dropRng, slot,
      live: null, lastSeen: 0, ring: [], detail: [], minuteP: { sum: 0, n: 0 }, prevRx: null,
      openTrip: null, openSession: null, fenceNow: null, openVisit: null, dtcOpen: new Map(), physDtc: new Set(),
      windows, interrupts, openAlerts: {}, pendingSnapshots: [], eValid: new Map(),
    };
  }

  private ctx(r: VehicleRuntime, t: number): StepContext {
    const h = istHour(t);
    const v = r.vehicle;
    let operating = true;
    let shiftBreak = false;
    const stagger = (r.slot % 5) * 0.045; // departures staggered ~2.7 min apart after a break
    if (v.siteId === 'site-a') {
      shiftBreak = (h >= 5.75 && h < 6.25 + stagger) || (h >= 13.75 && h < 14.25 + stagger) || (h >= 21.75 && h < 22.25 + stagger);
    } else if (r.model.type === 'Shuttle') {
      operating = h >= 6.5 + stagger && h < 22;
      shiftBreak = h >= 13 && h < 13.5 + stagger;
    } else {
      operating = h >= 7 && h < 19.5;
      shiftBreak = h >= 13 && h < 13.5;
    }
    const atWorkshop = v.scenario === 'maintenance' && t >= this.t0 - 2 * DAY - 5 * HOUR;
    const inv = v.scenario === 'inverterFault' && (t >= this.t0 - 2 * HOUR || (t >= this.t0 - 3 * DAY - 6 * HOUR && t < this.t0 - 3 * DAY - 5 * HOUR));
    const spreadBase = v.scenario === 'thermalSpread' ? 3 + 5.2 * Math.min(1, Math.max(0, (t - this.start) / (HISTORY_DAYS * DAY))) : 2.2 + (r.slot % 3) * 0.3;
    const intr = r.interrupts.find((x) => !x.used && t >= x.after);
    return {
      t, hourIst: h, ambient: ambientAt(h), operating, shiftBreak, atWorkshop,
      invBoost: inv ? 60 : 0,
      rrFactor: v.id === 'EV-02' && t >= this.t0 - 3 * DAY ? 1.45 : 1,
      spreadBase, interruptPlanned: intr ? intr.key : null,
      bay: r.site.chargingBay, workshop: r.site.workshop, slot: r.slot,
      chargeBias: [0, 9, 4, 13, 6, 2, 11, 7, 0, 5, 10, 3][r.slot % 12],
      vFactor: 0.93 + ((r.slot * 37) % 10) / 100,
    };
  }

  private advance(r: VehicleRuntime, t: number, dt: number) {
    const ev = step(r.vehicle, r.model, r.geom, r.st, this.ctx(r, t), dt, r.rng);
    if (ev) {
      const it = r.interrupts.find((x) => !x.used && x.key === ev);
      if (it) it.used = true;
    }
    r.minuteP.sum += r.st.powerKw * dt;
    r.minuteP.n += dt;
  }

  // ------------------------------------------------------------------ decode
  /** What the platform can see: physics passed through the model's signal map + DBC resolution. */
  toTelemetry(r: VehicleRuntime, t: number, powerOverride?: number): Telemetry {
    const { st, model: m, vehicle: v } = r;
    const has = (k: SignalKey) => m.signals.includes(k);
    const q = (x: number, res: number) => Math.round(x / res) * res;
    const vcu: VcuState = st.mode === 'OFF' ? 'OFF' : st.mode === 'CHARGING' || st.mode === 'CHARGE_COMPLETE' ? 'CHARGING' : st.speed > 0.5 ? 'DRIVE' : 'READY';
    const chg: ChargingState = st.chargeFault ? 'FAULT' : st.mode === 'CHARGING' ? 'CHARGING' : st.mode === 'CHARGE_COMPLETE' ? 'COMPLETE' : 'NOT_CHARGING';
    const p = powerOverride ?? st.powerKw;
    const packV = q(st.packV, 0.1);
    const packI = q((p * 1000) / st.packV, 0.1);
    const tAvg = st.bT;
    const rpm = (st.speed / 3.6 / m.wheelRadiusM) * m.gearRatio * (60 / (2 * Math.PI));
    const torque = rpm > 30 ? Math.max(-m.maxTorqueNm, Math.min(m.maxTorqueNm, (st.motorKw * 1000) / (rpm * 2 * Math.PI / 60))) : 0;
    const usable = m.usableKwh ?? 0;

    // diagnostic conditions
    const active = new Set<string>();
    for (const w of r.windows) if (t >= w.start && t < w.end) active.add(w.key);
    if (st.invT > 88) r.physDtc.add('MCU_INV_OT');
    else if (st.invT < 80) r.physDtc.delete('MCU_INV_OT');
    if (st.spread >= 7.2) r.physDtc.add('BMS_T_SPREAD');
    else if (st.spread < 6.0) r.physDtc.delete('BMS_T_SPREAD');
    r.physDtc.forEach((k) => active.add(k));
    if (st.chargeFault) active.add(st.chargeFault);

    const chargeKw = st.mode === 'CHARGING' ? st.chargeKw : 0;
    return {
      t, vehicleId: v.id,
      vcuState: has('vehicleState') ? vcu : null,
      driveMode: has('driveMode') && st.mode !== 'OFF' ? st.driveMode : null,
      soc: has('soc') ? q(st.soc, 0.4) : null,
      soh: has('soh') ? q(v.sohPct, 0.4) : null,
      packV: has('packV') ? packV : null,
      packI: has('packI') ? packI : null,
      powerKw: has('packV') && has('packI') ? (packV * packI) / 1000 : null,
      battTmax: has('battTmax') ? Math.round(tAvg + st.spread * 0.55) : null,
      battTmin: has('battTmin') ? Math.round(tAvg - st.spread * 0.45) : null,
      battTavg: has('battTavg') ? Math.round(tAvg) : null,
      speed: has('speed') ? q(st.speed, 1 / 256) : null,
      gpsSpeed: Math.max(0, st.speed + (st.speed > 1 ? (r.rng() - 0.5) * 1.2 : 0)),
      odometer: has('odometer') ? q(st.odo, 0.005) : null,
      motorRpm: has('motorRpm') ? Math.round(rpm) : null,
      motorTorque: has('motorTorque') ? q(torque, 0.1) : null,
      motorTemp: has('motorTemp') ? Math.round(st.motorT) : null,
      inverterTemp: has('inverterTemp') ? Math.round(st.invT) : null,
      energyRemaining: has('energyRemaining') ? q((st.soc / 100) * usable * (v.sohPct / 100), 0.1) : null,
      cumDischarge: has('cumDischarge') ? q(r.vehicle.sohPct * 300 + st.eOut, 0.1) : null,
      cumCharge: has('cumCharge') ? q(r.vehicle.sohPct * 290 + st.eIn, 0.1) : null,
      cumRegen: has('cumRegen') ? q(r.vehicle.sohPct * 9 + st.eRegen, 0.01) : null,
      chargeState: has('chargeState') ? chg : null,
      chargeV: has('chargeV') && chargeKw > 0 ? packV : null,
      chargeI: has('chargeI') && chargeKw > 0 ? q((chargeKw * 1000) / packV, 0.1) : null,
      chargeKw: has('chargeV') && has('chargeI') && chargeKw > 0 ? chargeKw : null,
      lat: st.pos.lat, lng: st.pos.lng, heading: st.heading,
      fence: this.fenceAt(r),
      activeDtcs: [...active],
    };
  }

  private fenceAt(r: VehicleRuntime): string | null {
    for (const f of r.site.geofences) if (pointInPolygon(r.st.pos, f.polygon)) return f.id;
    return null;
  }

  private received(r: VehicleRuntime, t: number): boolean {
    const v = r.vehicle;
    if (v.scenario === 'offline' && t > this.t0 - 3 * HOUR - 12 * MIN) return false;
    let p = 0.004;
    if (v.scenario === 'delayed') p = 0.07;
    const f = r.st.s / r.geom.pl.length;
    if (r.st.mode === 'DRIVING' || r.st.mode === 'STOPPED') {
      for (const [a, b] of r.geom.route.poorCoverage ?? []) if (f >= a && f <= b) p = Math.max(p, 0.3);
    }
    return r.dropRng() >= p;
  }

  // ------------------------------------------------------------------ history
  private runHistory() {
    const fastUntil = this.t0 - 5 * MIN; // last 5 minutes run at 1 Hz so live charts are populated on open
    for (let t = this.start + MIN; t <= fastUntil; t += MIN) {
      for (const r of this.rt) {
        this.advance(r, t, 60);
        this.onMinute(r, t);
      }
      this.checkDayClose(t);
    }
    this.simTime = fastUntil;
    this.tick(this.t0);
  }

  // ------------------------------------------------------------------ live
  tick(now: number) {
    let target = Math.floor(now / 1000) * 1000;
    if (target - this.simTime > 6 * HOUR) target = this.simTime + 6 * HOUR; // guard against very long sleeps
    let changed = false;
    while (this.simTime < target) {
      const remaining = target - this.simTime;
      const dtMs = remaining > 6 * MIN ? Math.min(MIN - (this.simTime % MIN) || MIN, remaining) : 1000;
      const t = this.simTime + dtMs;
      const crossesMinute = Math.floor(t / MIN) > Math.floor(this.simTime / MIN);
      for (const r of this.rt) {
        this.advance(r, t, dtMs / 1000);
        const tel = this.toTelemetry(r, t);
        r.ring.push(tel);
        if (r.ring.length > RING_KEEP) r.ring.shift();
        if (r.vehicle.scenario === 'offline') continue;
        if (r.vehicle.scenario === 'delayed') {
          // backhaul is slow: batches arrive every 90 s and are ~150 s old
          if (Math.floor(t / 1000) % 90 === 0) {
            const lagged = r.ring.find((x) => x.t >= t - 150_000) ?? tel;
            r.live = lagged;
            r.lastSeen = lagged.t;
          }
        } else {
          r.live = tel;
          r.lastSeen = t;
        }
      }
      if (crossesMinute) {
        const tm = Math.floor(t / MIN) * MIN;
        for (const r of this.rt) this.onMinute(r, tm);
        this.checkDayClose(tm);
      }
      this.simTime = t;
      changed = true;
    }
    if (changed) {
      this.checkOffline(this.simTime);
      this.version++;
    }
    return changed;
  }

  // ------------------------------------------------------------------ recorder
  private dayStats(vid: string, day: string): DailyStats {
    const k = `${vid}|${day}`;
    let d = this.daily.get(k);
    if (!d) {
      d = { day, vehicleId: vid, distanceKm: 0, gpsDistanceKm: 0, energyOutKwh: 0, energyInKwh: 0, regenKwh: 0, stationaryKwh: 0, minutes: { operating: 0, moving: 0, stopped: 0, charging: 0, off: 0, noData: 0 }, expected: 0, received: 0, trips: 0, sessions: 0, faults: 0, socMin: null, tSpreadMax: null, energyCoverage: 100 };
      this.daily.set(k, d);
    }
    return d;
  }

  private onMinute(r: VehicleRuntime, t: number) {
    const avgP = r.minuteP.n ? r.minuteP.sum / r.minuteP.n : r.st.powerKw;
    r.minuteP = { sum: 0, n: 0 };
    const vid = r.vehicle.id;
    const dayKey = istDayKey(t);
    const day = this.dayStats(vid, dayKey);
    const hk = `${vid}|${istHourKey(t)}`;
    const hs = this.hourly.get(hk) ?? { expected: 0, received: 0 };
    hs.expected++;
    day.expected++;
    this.hourly.set(hk, hs);
    if (!this.received(r, t)) {
      day.minutes.noData++;
      return;
    }
    hs.received++;
    day.received++;
    const tel = this.toTelemetry(r, t, avgP);
    r.detail.push(tel);
    while (r.detail.length && r.detail[0].t < t - DETAIL_KEEP) r.detail.shift();
    this.process(r, tel, day, dayKey);
    r.prevRx = tel;
  }

  private process(r: VehicleRuntime, tel: Telemetry, day: DailyStats, dayKey: string) {
    const th = getThresholds();
    const prev = r.prevRx;
    const gapMin = prev ? (tel.t - prev.t) / MIN : Infinity;
    const speed = tel.speed ?? tel.gpsSpeed;
    // A minute counts as moving if the vehicle is moving now OR covered distance since the last
    // sample (a vehicle that drove 50 s and stopped 10 s ago was not "stationary" for that minute).
    const movedKm = prev && gapMin <= 2 && tel.odometer !== null && prev.odometer !== null ? tel.odometer - prev.odometer : 0;
    const moving = speed > th.movingSpeedKmh || movedKm > 0.03;
    const operating = tel.vcuState === 'READY' || tel.vcuState === 'DRIVE';
    const charging = isCharging(tel);

    if (charging || tel.chargeState === 'COMPLETE') day.minutes.charging++;
    else if (operating) {
      day.minutes.operating++;
      if (moving) day.minutes.moving++;
      else day.minutes.stopped++;
    } else day.minutes.off++;
    if (tel.soc !== null) day.socMin = day.socMin === null ? tel.soc : Math.min(day.socMin, tel.soc);
    if (tel.battTmax !== null && tel.battTmin !== null) day.tSpreadMax = Math.max(day.tSpreadMax ?? 0, tel.battTmax - tel.battTmin);

    // ---- energy & distance deltas (measurement basis depends on the signal map)
    let dOut = 0, dIn = 0, dRegen = 0, eValid = false;
    if (prev && tel.cumDischarge !== null && prev.cumDischarge !== null && tel.cumCharge !== null && prev.cumCharge !== null) {
      dOut = Math.max(0, tel.cumDischarge - prev.cumDischarge);
      dIn = Math.max(0, tel.cumCharge - prev.cumCharge);
      eValid = true;
    } else if (prev && gapMin <= 2 && tel.powerKw !== null) {
      const hrs = gapMin / 60;
      dOut = Math.max(0, tel.powerKw) * hrs;
      dIn = Math.max(0, -tel.powerKw) * hrs;
      eValid = true;
    }
    if (prev && tel.cumRegen !== null && prev.cumRegen !== null) dRegen = Math.max(0, tel.cumRegen - prev.cumRegen);
    else if (prev && gapMin <= 2 && moving && !charging && tel.powerKw !== null && tel.powerKw < 0) dRegen = (-tel.powerKw * gapMin) / 60;
    const dist = prev && tel.odometer !== null && prev.odometer !== null ? Math.max(0, tel.odometer - prev.odometer) : 0;
    const gpsD = prev && gapMin <= 5 ? haversineM(prev, tel) / 1000 : 0;

    day.energyOutKwh += dOut;
    day.energyInKwh += dIn;
    day.regenKwh += dRegen;
    day.distanceKm += dist;
    day.gpsDistanceKm += gpsD;
    if (operating && !moving && !charging) day.stationaryKwh += dOut;
    const ev = (r.eValid.get(dayKey) ?? 0) + (eValid ? 1 : 0);
    r.eValid.set(dayKey, ev);
    day.energyCoverage = (ev / Math.max(1, day.received)) * 100;
    const basis = tel.cumDischarge !== null ? 'Δ BMS cumulative discharge counter (CAN)' : '∫ pack V × I over 1-min samples (calculated)';

    // ---- trips: movement-based, ends at first stationary sample
    if (moving) {
      if (!r.openTrip) {
        const st = prev && gapMin <= 2 ? prev : tel;
        r.openTrip = { start: st.t, startTel: st, gps: 0, energy: 0, energyValid: true, regen: 0, maxSpeed: 0, startFence: st.fence, n: 0, nValid: 0, basis };
      }
      const tr = r.openTrip;
      tr.gps += gpsD;
      tr.energy += dOut;
      tr.regen += dRegen;
      tr.maxSpeed = Math.max(tr.maxSpeed, speed);
      tr.n++;
      if (eValid) tr.nValid++;
    } else if (r.openTrip) {
      const tr = r.openTrip;
      tr.gps += gpsD;
      tr.energy += dOut;
      tr.regen += dRegen;
      tr.n++;
      if (eValid) tr.nValid++;
      const distanceKm = tel.odometer !== null && tr.startTel.odometer !== null ? tel.odometer - tr.startTel.odometer : tr.gps;
      if (distanceKm > 0.05) {
        const cov = (tr.nValid / Math.max(1, tr.n)) * 100;
        this.trips.push({
          id: `T${++this.seq}`, vehicleId: r.vehicle.id, start: tr.start, end: tel.t,
          startOdo: tr.startTel.odometer, endOdo: tel.odometer, distanceKm,
          distanceSource: tel.odometer !== null ? 'CAN odometer' : 'GPS', gpsDistanceKm: tr.gps,
          energyKwh: cov >= 80 ? tr.energy : null, energyBasis: tr.basis, regenKwh: tr.regen,
          socStart: tr.startTel.soc, socEnd: tel.soc, maxSpeed: tr.maxSpeed,
          startFence: tr.startFence, endFence: tel.fence, coveragePct: cov,
        });
        day.trips++;
      }
      r.openTrip = null;
    }

    // ---- charging sessions
    if (charging) {
      if (!r.openSession) {
        r.openSession = { start: tel.t, socStart: prev?.soc ?? tel.soc, energy: 0, peak: 0, sumKw: 0, n: 0, basis: tel.cumCharge !== null ? 'Δ BMS cumulative charge counter (CAN)' : '∫ pack V × I while charging (calculated)', bay: tel.fence ?? 'Unknown bay' };
      }
      const s = r.openSession;
      s.energy += dIn;
      const kw = tel.chargeKw ?? Math.max(0, -(tel.powerKw ?? 0));
      s.peak = Math.max(s.peak, kw);
      s.sumKw += kw;
      s.n++;
    } else if (r.openSession) {
      const s = r.openSession;
      const status: ChargingSession['status'] = tel.chargeState === 'FAULT' ? 'INTERRUPTED' : 'COMPLETE';
      const faultKey = tel.chargeState === 'FAULT' ? tel.activeDtcs.find((k) => DTCS[k]?.ecu === 'Charger' || DTCS[k]?.ecu === 'OBC') : undefined;
      this.sessions.push({
        id: `C${++this.seq}`, vehicleId: r.vehicle.id, start: s.start, end: tel.t, socStart: s.socStart, socEnd: tel.soc,
        energyAddedKwh: s.energy, energyBasis: s.basis, peakKw: s.peak, avgKw: s.sumKw / Math.max(1, s.n), status, faultKey,
        bay: s.bay, interface: r.model.chargeInterface,
      });
      day.sessions++;
      if (status === 'INTERRUPTED') {
        const d = faultKey ? DTCS[faultKey] : null;
        this.raise(r, 'CHARGE_INTERRUPTED', 'Charging interrupted', `Session stopped at SOC ${tel.soc ?? '—'}% · ${d ? dtcDescription(d) : 'charger state changed unexpectedly'}`, 'Warning', 'Vehicle signal', tel.t, false);
      }
      r.openSession = null;
    }

    // ---- geofence visits
    if (tel.fence !== r.fenceNow) {
      if (r.openVisit) r.openVisit.exit = tel.t;
      r.openVisit = null;
      if (tel.fence) {
        r.openVisit = { id: `G${++this.seq}`, vehicleId: r.vehicle.id, fenceId: tel.fence, enter: tel.t, exit: null };
        this.visits.push(r.openVisit);
      }
      r.fenceNow = tel.fence;
    }

    // ---- DTCs (occurrence history + freeze-frame)
    for (const ps of r.pendingSnapshots) {
      if (ps.left > 0) { ps.rec.snapshot.push(tel); ps.left--; }
    }
    r.pendingSnapshots = r.pendingSnapshots.filter((p) => p.left > 0);
    const now = new Set(tel.activeDtcs);
    for (const key of now) {
      if (r.dtcOpen.has(key)) {
        r.dtcOpen.get(key)!.lastSeen = tel.t;
        continue;
      }
      let rec = this.dtcs.find((d) => d.vehicleId === r.vehicle.id && d.def.key === key);
      if (!rec) {
        rec = { id: `D${++this.seq}`, vehicleId: r.vehicle.id, def: DTCS[key], firstSeen: tel.t, lastSeen: tel.t, occurrences: 0, active: true, snapshot: [] };
        this.dtcs.push(rec);
      }
      rec.occurrences++;
      rec.active = true;
      rec.lastSeen = tel.t;
      rec.snapshot = r.detail.slice(-6);
      r.pendingSnapshots.push({ rec, left: 5 });
      r.dtcOpen.set(key, rec);
      this.occurrences.push({ dtcId: rec.id, start: tel.t, end: null });
      day.faults++;
      const d = DTCS[key];
      this.raise(r, 'DTC', `${d.ecu} fault · ${dtcCode(d)}`, dtcDescription(d), d.severity, 'ECU fault', tel.t, true, key);
    }
    for (const [key, rec] of r.dtcOpen) {
      if (now.has(key)) continue;
      rec.active = false;
      const occ = [...this.occurrences].reverse().find((o) => o.dtcId === rec.id && o.end === null);
      if (occ) occ.end = tel.t;
      r.dtcOpen.delete(key);
      this.clearCondition(r, 'DTC', tel.t, key);
    }

    // ---- threshold rules with hysteresis
    this.rule(r, 'LOW_SOC', tel.soc, (v) => v < th.lowSoc, (v) => v >= th.lowSocClear, tel.t, (v) => [`Low battery SOC`, `SOC ${v.toFixed(1)}% is below the configured ${th.lowSoc}% threshold`]);
    this.rule(r, 'HIGH_BATT_TEMP', tel.battTmax, (v) => v > th.battTempHigh, (v) => v <= th.battTempClear, tel.t, (v) => [`High battery temperature`, `Max pack temperature ${v} °C above ${th.battTempHigh} °C (demo limit – OEM value required)`]);
    this.rule(r, 'HIGH_MOTOR_TEMP', tel.motorTemp, (v) => v > th.motorTempHigh, (v) => v <= th.motorTempClear, tel.t, (v) => [`High motor temperature`, `Motor temperature ${v} °C above ${th.motorTempHigh} °C`]);
    this.rule(r, 'HIGH_INVERTER_TEMP', tel.inverterTemp, (v) => v > th.inverterTempHigh, (v) => v <= th.inverterTempClear, tel.t, (v) => [`High inverter temperature`, `Inverter temperature ${v} °C above ${th.inverterTempHigh} °C`]);
  }

  private rule(r: VehicleRuntime, kind: AlertKind, v: number | null, trip: (v: number) => boolean, clear: (v: number) => boolean, t: number, text: (v: number) => [string, string]) {
    if (v === null) return;
    const open = r.openAlerts[kind];
    if (!open && trip(v)) {
      const [title, detail] = text(v);
      this.raise(r, kind, title, detail, 'Unclassified', 'Vehicle signal', t, true);
    } else if (open && clear(v)) {
      this.clearCondition(r, kind, t);
    }
  }

  private alertKey(kind: AlertKind, sub?: string): string {
    return sub ? `${kind}:${sub}` : kind;
  }

  raise(r: VehicleRuntime, kind: AlertKind, title: string, detail: string, severity: DtcSeverity, category: AlertRecord['category'], t: number, condition: boolean, sub?: string) {
    const historical = t < this.t0 - 6 * HOUR;
    const a: AlertRecord = {
      id: `A${++this.seq}`, vehicleId: r.vehicle.id, kind, title, detail, severity, raisedAt: t, clearedAt: null,
      state: 'ACTIVE', conditionActive: condition, category, audit: [{ t, actor: 'system', action: 'Raised', note: detail }],
    };
    if (historical) {
      const ackT = t + Math.round(between(r.rng, 4, 38)) * MIN;
      a.state = condition ? 'ACKNOWLEDGED' : 'CLEARED';
      a.audit.push({ t: ackT, actor: 'ops.supervisor', action: 'Acknowledged', note: 'Reviewed during shift (demo history)' });
      if (!condition) {
        a.clearedAt = ackT;
        a.audit.push({ t: ackT, actor: 'ops.supervisor', action: 'Cleared' });
      }
    }
    this.alerts.push(a);
    if (condition) r.openAlerts[this.alertKey(kind, sub)] = a;
    return a;
  }

  private clearCondition(r: VehicleRuntime, kind: AlertKind, t: number, sub?: string) {
    const k = this.alertKey(kind, sub);
    const a = r.openAlerts[k];
    if (!a) return;
    a.conditionActive = false;
    a.clearedAt = t;
    if (a.state === 'ACKNOWLEDGED') {
      a.state = 'CLEARED';
      a.audit.push({ t, actor: 'system', action: 'Cleared', note: 'Condition no longer present' });
    } else {
      a.audit.push({ t, actor: 'system', action: 'Condition cleared', note: 'Awaiting acknowledgement' });
    }
    delete r.openAlerts[k];
  }

  private checkOffline(now: number) {
    const th = getThresholds();
    for (const r of this.rt) {
      const last = r.lastSeen || (r.prevRx?.t ?? 0);
      const stale = now - last > th.offlineMinutes * MIN;
      if (stale && !r.openAlerts.DEVICE_OFFLINE) {
        this.raise(r, 'DEVICE_OFFLINE', 'Device offline / stale data', `No valid telemetry since ${new Date(last).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })} IST. Telematics connectivity issue – vehicle ECU status unknown.`, 'Unclassified', 'Connectivity', last + th.offlineMinutes * MIN, true);
      } else if (!stale && r.openAlerts.DEVICE_OFFLINE) {
        this.clearCondition(r, 'DEVICE_OFFLINE', now);
      }
    }
  }

  private checkDayClose(t: number) {
    const day = istDayKey(t);
    if (!this.lastDayKey) { this.lastDayKey = day; return; }
    if (day === this.lastDayKey) return;
    const closed = this.lastDayKey;
    this.lastDayKey = day;
    const th = getThresholds();
    // Unexpected energy use: kWh/km vs median of same-model peers at the same site that day.
    for (const r of this.rt) {
      const d = this.daily.get(`${r.vehicle.id}|${closed}`);
      if (!d || d.distanceKm < 15 || d.energyCoverage < 90) continue;
      const peers = this.rt
        .filter((p) => p !== r && p.vehicle.modelId === r.vehicle.modelId && p.vehicle.siteId === r.vehicle.siteId)
        .map((p) => this.daily.get(`${p.vehicle.id}|${closed}`))
        .filter((x): x is DailyStats => !!x && x.distanceKm >= 15 && x.energyCoverage >= 90)
        .map((x) => x.energyOutKwh / x.distanceKm);
      if (peers.length < 2) continue;
      const base = median(peers);
      const mine = d.energyOutKwh / d.distanceKm;
      const over = ((mine - base) / base) * 100;
      if (over > th.energyAnomalyPct) {
        this.raise(r, 'ENERGY_ANOMALY', 'Unexpected energy use', `${closed}: ${mine.toFixed(2)} kWh/km is ${over.toFixed(0)}% above peer median ${base.toFixed(2)} kWh/km (same model, same site). Analytics alert – not a safety alarm.`, 'Info', 'Analytics', t, false);
      }
    }
  }

  // ------------------------------------------------------------------ user actions
  acknowledge(id: string, actor: string, note?: string) {
    const a = this.alerts.find((x) => x.id === id);
    if (!a || a.state !== 'ACTIVE') return;
    a.audit.push({ t: this.simTime, actor, action: 'Acknowledged', note });
    if (a.conditionActive) a.state = 'ACKNOWLEDGED';
    else {
      a.state = 'CLEARED';
      a.clearedAt = a.clearedAt ?? this.simTime;
      a.audit.push({ t: this.simTime, actor: 'system', action: 'Cleared', note: 'Condition already cleared' });
    }
    this.version++;
  }

  clear(id: string, actor: string) {
    const a = this.alerts.find((x) => x.id === id);
    if (!a || a.conditionActive || a.state === 'CLEARED') return;
    a.state = 'CLEARED';
    a.clearedAt = this.simTime;
    a.audit.push({ t: this.simTime, actor, action: 'Cleared' });
    this.version++;
  }

  /** Closed sessions plus sessions currently in progress (last known state). */
  allSessions(): ChargingSession[] {
    const open: ChargingSession[] = this.rt.filter((r) => r.openSession).map((r) => {
      const s = r.openSession!;
      return {
        id: `open-${r.vehicle.id}`, vehicleId: r.vehicle.id, start: s.start, end: null, socStart: s.socStart, socEnd: r.prevRx?.soc ?? null,
        energyAddedKwh: s.energy, energyBasis: s.basis, peakKw: s.peak, avgKw: s.sumKw / Math.max(1, s.n), status: 'IN_PROGRESS', bay: s.bay, interface: r.model.chargeInterface,
      };
    });
    return [...this.sessions, ...open];
  }

  runtime(id: string) {
    return this.rt.find((r) => r.vehicle.id === id)!;
  }
}

let instance: FleetEngine | null = null;
export function getEngine(): FleetEngine {
  if (!instance) instance = new FleetEngine(Date.now());
  return instance;
}

export { chargeTarget };
