/**
 * Simple, explainable longitudinal EV model that drives the DEMO data feed.
 * It produces ground-truth physics; what the platform can *see* is decided
 * later by the vehicle model's signal map (see toTelemetry in engine.ts).
 */
import type { DriveMode, LatLng, RouteDef, Vehicle, VehicleMode, VehicleModel } from '@/domain/types';
import { buildPolyline, offsetM, pointAt, type Polyline } from '@/utils/geo';
import { between, type Rng } from './rng';

export interface RouteGeom {
  route: RouteDef;
  pl: Polyline;
  stops: { s: number; name: string; dwellSec: [number, number]; aux?: number }[];
}

export function routeGeom(route: RouteDef): RouteGeom {
  const pl = buildPolyline(route.points);
  const stops = route.stops.map((st) => ({ s: pl.cum[st.idx], name: st.name, dwellSec: st.dwellSec, aux: st.aux })).sort((a, b) => a.s - b.s);
  return { route, pl, stops };
}

export interface PhysState {
  mode: VehicleMode;
  s: number;
  stopIdx: number;
  dwellLeft: number;
  dwellAux: number;
  speed: number;
  soc: number;
  odo: number;
  eOut: number;
  eIn: number;
  eRegen: number;
  bT: number;
  motorT: number;
  invT: number;
  needCharge: boolean;
  completeLeft: number;
  offLeft: number;
  driveMode: DriveMode;
  powerKw: number;
  motorKw: number;
  chargeKw: number;
  packV: number;
  packI: number;
  pos: LatLng;
  heading: number;
  spread: number;
  chargeFault: string | null;
  chargeElapsed: number;
}

export interface StepContext {
  t: number;
  hourIst: number;
  ambient: number;
  operating: boolean;
  shiftBreak: boolean;
  atWorkshop: boolean;
  invBoost: number;
  rrFactor: number;
  spreadBase: number;
  interruptPlanned: string | null;
  bay: LatLng;
  workshop: LatLng;
  slot: number;
  chargeBias: number;
  vFactor: number;
}

const G = 9.81;
const CRR = 0.02;

export const ambientAt = (hourIst: number) => 26 + 6 * Math.sin((2 * Math.PI * (hourIst - 9)) / 24);

const tempGain = (m: VehicleModel) => (m.type === 'Dumper' ? 0.26 : m.type === 'Loader' ? 0.55 : 1.5);

export function chargeThreshold(m: VehicleModel) {
  return m.type === 'Shuttle' ? 30 : 24;
}

export function chargeTarget(m: VehicleModel) {
  return m.type === 'Shuttle' ? 95 : 92;
}

function ocvPerCell(m: VehicleModel, soc: number) {
  if (m.chemistry === 'LFP') {
    let v = 3.12 + 0.2 * (soc / 100);
    if (soc > 95) v += (soc - 95) * 0.02;
    if (soc < 10) v -= (10 - soc) * 0.025;
    return v;
  }
  return 3.45 + 0.72 * (soc / 100);
}

export function initState(v: Vehicle, m: VehicleModel, g: RouteGeom, rng: Rng, ambient: number): PhysState {
  const s = v.phase * g.pl.length;
  const p = pointAt(g.pl, s);
  return {
    mode: 'OFF', s, stopIdx: g.stops.findIndex((x) => x.s > s), dwellLeft: 0, dwellAux: m.auxKw, speed: 0,
    soc: between(rng, 72, 94), odo: between(rng, 4200, 16800), eOut: 0, eIn: 0, eRegen: 0,
    bT: ambient + 2, motorT: ambient, invT: ambient, needCharge: false, completeLeft: 0, offLeft: 0,
    driveMode: m.type === 'Shuttle' ? 'ECO' : 'NORMAL', powerKw: 0, motorKw: 0, chargeKw: 0,
    packV: m.cellsSeries * ocvPerCell(m, 80), packI: 0, pos: p.p, heading: p.heading, spread: 3, chargeFault: null, chargeElapsed: 0,
  };
}

/** Mean grade over the stretch [s0, s0 + ds] actually driven in this step (steps can be ~400 m long). */
function gradeOver(g: RouteGeom, s0: number, ds: number, loaded: boolean) {
  const r = g.route;
  if (!r.ramps) return loaded ? r.gradeLoaded : r.gradeEmpty;
  if (ds <= 0) return 0;
  const L = g.pl.length;
  const a = s0 / L, b = (s0 + ds) / L;
  let acc = 0;
  for (const [ra, rb, gr] of r.ramps) acc += Math.max(0, Math.min(b, rb) - Math.max(a, ra)) * gr;
  return acc / (b - a);
}

function isLoaded(g: RouteGeom, s: number) {
  const f = s / g.pl.length;
  return f >= g.route.loadedFrom && f < g.route.loadedTo;
}

/** Advance the vehicle by dt seconds. Returns an event name when a charger interruption happens. */
export function step(v: Vehicle, m: VehicleModel, g: RouteGeom, st: PhysState, ctx: StepContext, dt: number, rng: Rng): string | null {
  let event: string | null = null;
  const capacityKwh = m.nominalKwh * 0.96;
  const L = g.pl.length;
  let motorKw = 0;
  let aux = 0;
  st.chargeKw = 0;

  // ---- mode transitions that depend on schedule
  if (ctx.atWorkshop) {
    st.mode = 'OFF';
    st.speed = 0;
  } else if (st.mode === 'OFF') {
    if (st.offLeft > 0) {
      st.offLeft -= dt;
    } else if (st.soc < chargeThreshold(m) + ctx.chargeBias + 6 || (ctx.shiftBreak && st.soc < 42 + ctx.chargeBias) || (!ctx.operating && st.soc < 90)) {
      st.mode = 'CHARGING';
      st.chargeElapsed = 0;
    } else if (ctx.operating && !ctx.shiftBreak) {
      st.mode = 'DRIVING';
      st.s = 0;
      st.stopIdx = 0;
    }
  }

  switch (st.mode) {
    case 'DRIVING': {
      const loaded = isLoaded(g, st.s);
      const derate = ctx.invBoost > 0 && st.invT > 84 ? 0.6 : 1;
      const vmax = (loaded ? m.vmaxLoadedKmh : m.vmaxKmh) * derate * ctx.vFactor * (0.94 + 0.06 * Math.sin(st.s / 90));
      const accel = 3.6 * 0.6 * dt; // km/h gained per step
      st.speed = Math.min(vmax, st.speed + accel);
      let ds = (st.speed / 3.6) * dt;
      const s0 = st.s;
      const nextStop = g.stops[st.stopIdx];
      if (nextStop && st.s + ds >= nextStop.s && st.s < nextStop.s) {
        ds = nextStop.s - st.s;
        st.s = nextStop.s;
        st.mode = 'STOPPED';
        st.dwellLeft = between(rng, nextStop.dwellSec[0], nextStop.dwellSec[1]);
        st.dwellAux = nextStop.aux ?? m.auxKw;
        st.stopIdx++;
      } else if (st.s + ds >= L) {
        ds = L - st.s;
        st.s = 0;
        st.stopIdx = 0;
        if (st.needCharge || (ctx.shiftBreak && st.soc < 42 + ctx.chargeBias)) {
          st.mode = 'CHARGING';
          st.chargeElapsed = 0;
        } else if (!ctx.operating || ctx.shiftBreak) {
          st.mode = 'OFF';
        }
      } else {
        st.s += ds;
      }
      st.odo += ds / 1000;
      const mass = m.massKg + (loaded ? m.payloadKg : 0);
      const grade = gradeOver(g, s0, ds, loaded);
      // Traction energy follows the distance actually covered in this step (a step can end early at a stop).
      const vms = dt > 0 ? ds / dt : 0;
      const wheelKw = (mass * G * vms * (CRR * ctx.rrFactor + grade)) / 1000;
      motorKw = wheelKw > 0 ? wheelKw / 0.9 : wheelKw * 0.65;
      aux = m.auxKw;
      st.driveMode = m.type === 'Shuttle' ? 'ECO' : loaded && grade > 0.015 ? 'POWER' : 'NORMAL';
      if (st.soc < chargeThreshold(m) + ctx.chargeBias && !st.needCharge) {
        st.needCharge = true;
        st.stopIdx = g.stops.length; // low battery: skip remaining work stops, head back to the bay
      }
      if (st.mode !== 'DRIVING') st.speed = 0;
      break;
    }
    case 'STOPPED': {
      st.speed = 0;
      st.dwellLeft -= dt;
      aux = st.dwellAux;
      if (st.soc < chargeThreshold(m) + ctx.chargeBias && !st.needCharge) {
        st.needCharge = true;
        st.dwellLeft = Math.min(st.dwellLeft, 60); // finish the current bucket, then go charge
        st.stopIdx = g.stops.length;
      }
      if (st.dwellLeft <= 0) st.mode = 'DRIVING';
      break;
    }
    case 'CHARGING': {
      st.speed = 0;
      st.chargeElapsed += dt;
      const taper = st.soc < 80 ? 1 : Math.max(0.12, 1 - (st.soc - 80) / 22);
      st.chargeKw = m.chargeKw * taper * (0.97 + 0.03 * Math.sin(ctx.t / 60000));
      aux = 1.2;
      if (ctx.interruptPlanned && st.chargeElapsed > 1200 && !st.chargeFault) {
        st.chargeFault = ctx.interruptPlanned;
        event = ctx.interruptPlanned;
        st.mode = 'OFF';
        st.offLeft = 600;
        st.chargeKw = 0;
        break;
      }
      if (st.soc >= chargeTarget(m)) {
        st.mode = 'CHARGE_COMPLETE';
        st.completeLeft = 300;
        st.needCharge = false;
      }
      break;
    }
    case 'CHARGE_COMPLETE': {
      aux = 0.4;
      st.completeLeft -= dt;
      if (st.completeLeft <= 0) {
        st.mode = ctx.operating && !ctx.shiftBreak ? 'DRIVING' : 'OFF';
        st.s = 0;
        st.stopIdx = 0;
      }
      break;
    }
    case 'OFF':
      aux = 0;
      st.speed = 0;
      break;
  }

  if (st.mode !== 'OFF' && st.chargeFault && st.offLeft <= 0) st.chargeFault = null;

  // ---- electrical
  st.motorKw = motorKw;
  st.powerKw = motorKw + aux - st.chargeKw;
  if (motorKw < 0) st.eRegen += (-motorKw * dt) / 3600;
  if (st.powerKw > 0) st.eOut += (st.powerKw * dt) / 3600;
  else st.eIn += (-st.powerKw * dt) / 3600;
  st.soc = Math.max(1, Math.min(100, st.soc - ((st.powerKw * dt) / 3600 / capacityKwh) * 100));

  const v0 = m.cellsSeries * ocvPerCell(m, st.soc);
  const i0 = (st.powerKw * 1000) / v0;
  st.packV = v0 - i0 * m.packResistance;
  st.packI = (st.powerKw * 1000) / st.packV;

  // ---- thermal (first-order lags)
  const lag = (tau: number) => 1 - Math.exp(-dt / tau);
  const bTarget = ctx.ambient + 2 + 0.05 * Math.abs(st.powerKw) * (m.type === 'Shuttle' ? 3 : 1);
  st.bT += (bTarget - st.bT) * lag(1800);
  const k = tempGain(m);
  st.motorT += (ctx.ambient + 4 + k * Math.abs(motorKw) - st.motorT) * lag(900);
  st.invT += (ctx.ambient + 3 + 0.7 * k * Math.abs(motorKw) + ctx.invBoost - st.invT) * lag(600);
  st.spread = ctx.spreadBase * (0.86 + 0.14 * Math.min(1, Math.abs(st.powerKw) / 150));

  // ---- position
  if (ctx.atWorkshop) {
    st.pos = offsetM(ctx.workshop, (ctx.slot % 3) * 10, 0);
    st.heading = 90;
  } else if (st.mode === 'CHARGING' || st.mode === 'CHARGE_COMPLETE' || (st.mode === 'OFF' && st.s === 0)) {
    st.pos = offsetM(ctx.bay, (ctx.slot % 4) * 14 - 21, Math.floor(ctx.slot / 4) * 14 - 7);
    st.heading = 0;
  } else {
    const p = pointAt(g.pl, st.s);
    st.pos = p.p;
    st.heading = p.heading;
  }
  return event;
}
