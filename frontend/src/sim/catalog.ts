/**
 * DEMO fleet catalogue: sites, geofences, haul routes, vehicle models and vehicles.
 * Everything here is illustrative sample configuration, not customer data.
 */
import type { Geofence, LatLng, RouteDef, Site, Vehicle, VehicleModel, SignalKey, GeofenceKind } from '@/domain/types';
import { offsetM, squareAround } from '@/utils/geo';

const fence = (id: string, name: string, kind: GeofenceKind, c: LatLng, half: number): Geofence => ({
  id, name, kind, center: c, polygon: squareAround(c, half),
});

/**
 * Geometry is traced on Google satellite tiles so that zones and haul roads sit on real
 * pits, benches, dumps and plant roads rather than on town streets. `tile()` converts a
 * pixel position on the reference tile (900×700, centre 450,350) into lat/lng.
 */
const tile = (c: LatLng, metresPerPx: number) => (px: number, py: number): LatLng => offsetM(c, (px - 450) * metresPerPx, (350 - py) * metresPerPx);
const trace = (t: (x: number, y: number) => LatLng, pts: [number, number][]) => pts.map(([x, y]) => t(x, y));

// ---------------------------------------------------------------- Site A · open-cast mine
// Reference tile: zoom 15 around an iron-ore open-cast pit (4.616 m/px).
const ta = tile({ lat: 15.0617, lng: 76.6232 }, 4.616);
const A_CHG: [number, number] = [555, 385];
const A_WS: [number, number] = [612, 432];
const A_LZ1: [number, number] = [470, 290];
const A_FACE: [number, number] = [395, 160];
const A_DYN: [number, number] = [365, 72];
const A_LZ2: [number, number] = [560, 520];
const A_DYE: [number, number] = [718, 590];
const siteA: Site = {
  id: 'site-a',
  name: 'Site A · Mining Operations',
  short: 'Site A',
  location: 'Ballari–Sandur iron-ore belt, Karnataka (demo geometry)',
  center: ta(540, 330),
  zoom: 15,
  chargingBay: ta(...A_CHG),
  workshop: ta(...A_WS),
  geofences: [
    fence('A-CHG', 'Charging Bay A', 'charging', ta(...A_CHG), 55),
    fence('A-LZ1', 'Loading Zone 1', 'loading', ta(...A_LZ1), 75),
    fence('A-LZ2', 'Loading Zone 2', 'loading', ta(...A_LZ2), 75),
    fence('A-DY1', 'Dump Yard North', 'dump', ta(...A_DYN), 85),
    fence('A-DY2', 'Dump Yard East', 'dump', ta(...A_DYE), 90),
    fence('A-WS', 'Workshop', 'workshop', ta(...A_WS), 45),
    fence('A-FACE', 'Excavation Face', 'loading', ta(...A_FACE), 70),
  ],
  routes: [
    {
      id: 'haul-north', name: 'Haul Road North (LZ1 → DY North)',
      points: trace(ta, [A_CHG, [505, 405], [455, 393], [440, 340], A_LZ1, [442, 238], [412, 180], [386, 122], A_DYN, [398, 112], [427, 200], [452, 292], [457, 378], [510, 412], A_CHG]),
      stops: [{ idx: 4, name: 'Loading Zone 1', dwellSec: [200, 380] }, { idx: 8, name: 'Dump Yard North', dwellSec: [60, 120] }],
      gradeLoaded: 0.06, gradeEmpty: -0.06, loadedFrom: 0.24, loadedTo: 0.51,
      ramps: [[0.32, 0.46, 0.06], [0.62, 0.76, -0.06]], // 6 % pit ramp: loaded climb, empty descent
      poorCoverage: [[0.38, 0.5]],
    },
    {
      id: 'haul-east', name: 'Haul Road East (LZ2 → DY East)',
      points: trace(ta, [A_CHG, [546, 440], [553, 490], A_LZ2, [600, 558], [652, 580], A_DYE, [690, 562], [632, 532], [582, 482], [570, 422], A_CHG]),
      stops: [{ idx: 3, name: 'Loading Zone 2', dwellSec: [200, 360] }, { idx: 6, name: 'Dump Yard East', dwellSec: [60, 110] }],
      gradeLoaded: 0.055, gradeEmpty: -0.055, loadedFrom: 0.23, loadedTo: 0.53,
      ramps: [[0.3, 0.46, 0.055], [0.6, 0.76, -0.055]],
    },
    {
      id: 'loader-face', name: 'Excavation Face Cycle',
      // Loaders mostly work in place: long digging/loading dwells, short face ↔ stockpile moves.
      points: trace(ta, [A_CHG, [505, 405], [455, 393], [440, 340], [420, 252], A_FACE, [432, 222], A_LZ1, [432, 222], A_FACE, [432, 222], A_LZ1, [457, 378], [510, 412], A_CHG]),
      stops: [{ idx: 5, name: 'Excavation Face', dwellSec: [900, 1500], aux: 38 }, { idx: 7, name: 'Loading Zone 1', dwellSec: [300, 600], aux: 24 }, { idx: 9, name: 'Excavation Face', dwellSec: [900, 1500], aux: 38 }, { idx: 11, name: 'Loading Zone 1', dwellSec: [300, 600], aux: 24 }],
      gradeLoaded: 0.01, gradeEmpty: -0.01, loadedFrom: 0.4, loadedTo: 0.8,
    },
  ],
};

// ---------------------------------------------------------------- Site B · plant & stockyard
// Reference tile: zoom 16 over an industrial manufacturing complex at KGF (2.328 m/px).
const tb = tile({ lat: 12.9734, lng: 78.2427 }, 2.328);
const B_CHG: [number, number] = [650, 352];
const B_CAN: [number, number] = [560, 278];
const B_ADM: [number, number] = [430, 192];
const B_GATE: [number, number] = [330, 132];
const B_ASM: [number, number] = [292, 290];
const B_YARD: [number, number] = [334, 438];
const B_WS: [number, number] = [470, 541];
const siteB: Site = {
  id: 'site-b',
  name: 'Site B · Plant & Stockyard',
  short: 'Site B',
  location: 'KGF industrial complex, Karnataka (demo geometry)',
  center: tb(480, 300),
  zoom: 16,
  chargingBay: tb(...B_CHG),
  workshop: tb(...B_WS),
  geofences: [
    fence('B-CHG', 'EV Charging Hub', 'charging', tb(...B_CHG), 35),
    fence('B-GATE', 'Main Gate', 'gate', tb(...B_GATE), 28),
    fence('B-ADM', 'Admin Block Stop', 'stop', tb(...B_ADM), 28),
    fence('B-ASM', 'Assembly Shop Stop', 'stop', tb(...B_ASM), 32),
    fence('B-CAN', 'Canteen Stop', 'stop', tb(...B_CAN), 26),
    fence('B-YARD', 'Stockyard', 'loading', tb(...B_YARD), 50),
    fence('B-WS', 'Workshop', 'workshop', tb(...B_WS), 30),
  ],
  routes: [
    {
      id: 'shuttle-loop', name: 'Plant Shuttle Loop',
      points: trace(tb, [B_CHG, [612, 318], B_CAN, [495, 234], B_ADM, [380, 160], B_GATE, [300, 190], B_ASM, [278, 392], [318, 470], [355, 528], [490, 548], [600, 540], [700, 405], [672, 370], B_CHG]),
      stops: [{ idx: 2, name: 'Canteen', dwellSec: [120, 300] }, { idx: 4, name: 'Admin Block', dwellSec: [120, 300] }, { idx: 6, name: 'Main Gate', dwellSec: [240, 480] }, { idx: 8, name: 'Assembly Shop', dwellSec: [180, 420] }],
      gradeLoaded: 0.005, gradeEmpty: -0.005, loadedFrom: 0, loadedTo: 1,
    },
    {
      id: 'yard-loader', name: 'Stockyard Handling Cycle',
      points: trace(tb, [B_CHG, [672, 370], [700, 405], [600, 540], [490, 548], [355, 528], [318, 470], B_YARD, [318, 470], [355, 528], B_WS, [600, 540], [700, 405], [672, 370], B_CHG]),
      stops: [{ idx: 7, name: 'Stockyard Pile', dwellSec: [900, 1500], aux: 30 }, { idx: 10, name: 'Trailer Bay', dwellSec: [400, 800], aux: 20 }],
      gradeLoaded: 0.005, gradeEmpty: -0.005, loadedFrom: 0.3, loadedTo: 0.7,
    },
  ],
};

export const SITES: Site[] = [siteA, siteB];

// ---------------------------------------------------------------- Models
const FULL: SignalKey[] = ['soc', 'soh', 'packV', 'packI', 'battTmax', 'battTmin', 'battTavg', 'battSensors', 'speed', 'odometer', 'vehicleState', 'driveMode', 'readyToDrive', 'motorRpm', 'motorTorque', 'motorTemp', 'inverterTemp', 'dcBusV', 'dcBusI', 'energyRemaining', 'cumDischarge', 'cumCharge', 'cumRegen', 'chargeV', 'chargeI', 'chargeState', 'isolation', 'lvVoltage', 'coolantTemp'];

export const MODELS: VehicleModel[] = [
  {
    id: 'EVD-35', name: 'EVD-35 Electric Rear Dumper', type: 'Dumper', chemistry: 'LFP', cellsSeries: 192,
    nominalKwh: 420, usableKwh: 378, packResistance: 0.05, massKg: 32000, payloadKg: 30000, vmaxKmh: 25, vmaxLoadedKmh: 14,
    chargeKw: 240, chargeInterface: 'DC (GB/T-style)', auxKw: 6, wheelRadiusM: 0.85, gearRatio: 22, maxTorqueNm: 2400,
    signals: FULL, battSensors: 24,
    messages: ['VCU_Status', 'CCVS1', 'VDHR', 'VCU_Energy', 'MCU_Fast', 'MCU_Temps', 'BMS_Pack', 'BMS_Temps', 'BMS_Health', 'BMS_Energy', 'DM1', 'DCDC_Status', 'TMS_Status', 'BCL', 'BCS', 'CCS', 'IC_Status'],
  },
  {
    id: 'EVL-25', name: 'EVL-25 Electric Wheel Loader', type: 'Loader', chemistry: 'LFP', cellsSeries: 168,
    nominalKwh: 330, usableKwh: 300, packResistance: 0.07, massKg: 24000, payloadKg: 6000, vmaxKmh: 15, vmaxLoadedKmh: 10,
    chargeKw: 180, chargeInterface: 'DC (GB/T-style)', auxKw: 18, wheelRadiusM: 0.75, gearRatio: 26, maxTorqueNm: 1900,
    signals: FULL.filter((s) => s !== 'cumRegen'), battSensors: 16,
    messages: ['VCU_Status', 'CCVS1', 'VDHR', 'MCU_Fast', 'MCU_Temps', 'BMS_Pack', 'BMS_Temps', 'BMS_Health', 'BMS_Energy', 'DM1', 'DCDC_Status', 'TMS_Status', 'BCL', 'BCS', 'CCS', 'IC_Status'],
  },
  {
    id: 'EVS-12', name: 'EVS-12 Electric Personnel Shuttle', type: 'Shuttle', chemistry: 'NMC', cellsSeries: 96,
    nominalKwh: 110, usableKwh: null, packResistance: 0.09, massKg: 9000, payloadKg: 1500, vmaxKmh: 25, vmaxLoadedKmh: 25,
    chargeKw: 22, chargeInterface: 'AC On-board charger', auxKw: 2, wheelRadiusM: 0.4, gearRatio: 9.5, maxTorqueNm: 650,
    // Deliberately reduced signal map: no SOH, torque, energy counters or remaining energy.
    signals: ['soc', 'packV', 'packI', 'battTmax', 'battTmin', 'speed', 'odometer', 'vehicleState', 'driveMode', 'readyToDrive', 'motorRpm', 'motorTemp', 'inverterTemp', 'dcBusV', 'chargeV', 'chargeI', 'chargeState', 'lvVoltage'],
    battSensors: 8,
    messages: ['VCU_Status', 'CCVS1', 'VDHR', 'MCU_Fast', 'MCU_Temps', 'BMS_Pack', 'BMS_Temps', 'DM1', 'OBC_Status', 'DCDC_Status'],
  },
];

export const MODEL_BY_ID: Record<string, VehicleModel> = Object.fromEntries(MODELS.map((m) => [m.id, m]));

// ---------------------------------------------------------------- Vehicles
const v = (n: number, modelId: string, siteId: string, routeId: string, scenario: Vehicle['scenario'], sohPct: number, phase: number, commissioned: string): Vehicle => ({
  id: `EV-${String(n).padStart(2, '0')}`,
  name: `${modelId.split('-')[0] === 'EVD' ? 'Dumper' : modelId.startsWith('EVL') ? 'Loader' : 'Shuttle'} ${String(n).padStart(2, '0')}`,
  modelId, siteId, routeId, scenario, sohPct, phase, commissioned,
  regNo: `DEMO-${siteId === 'site-a' ? 'A' : 'B'}-${String(100 + n)}`,
  deviceId: `CTG-${(0x4a10 + n * 7).toString(16).toUpperCase()}`,
  firmware: n % 3 === 0 ? 'TCU 2.4.1' : 'TCU 2.4.3',
});

export const VEHICLES: Vehicle[] = [
  v(1, 'EVD-35', 'site-a', 'haul-north', 'normal', 97.4, 0.0, '2025-08-12'),
  v(2, 'EVD-35', 'site-a', 'haul-north', 'normal', 96.8, 0.35, '2025-08-12'),
  v(3, 'EVD-35', 'site-a', 'haul-east', 'thermalSpread', 95.9, 0.1, '2025-09-03'),
  v(4, 'EVD-35', 'site-a', 'haul-east', 'inverterFault', 94.2, 0.55, '2025-09-03'),
  v(5, 'EVD-35', 'site-a', 'haul-north', 'delayed', 98.1, 0.7, '2025-11-20'),
  v(6, 'EVL-25', 'site-a', 'loader-face', 'normal', 96.5, 0.2, '2025-10-01'),
  v(7, 'EVL-25', 'site-a', 'loader-face', 'normal', 97.9, 0.65, '2025-10-01'),
  v(8, 'EVD-35', 'site-a', 'haul-north', 'maintenance', 97.0, 0.5, '2025-11-20'),
  v(9, 'EVS-12', 'site-b', 'shuttle-loop', 'normal', 0, 0.0, '2026-01-15'),
  v(10, 'EVS-12', 'site-b', 'shuttle-loop', 'offline', 0, 0.33, '2026-01-15'),
  v(11, 'EVS-12', 'site-b', 'shuttle-loop', 'normal', 0, 0.66, '2026-02-02'),
  v(12, 'EVL-25', 'site-b', 'yard-loader', 'normal', 95.2, 0.4, '2025-12-10'),
];

export const VEHICLE_BY_ID: Record<string, Vehicle> = Object.fromEntries(VEHICLES.map((x) => [x.id, x]));
export const SITE_BY_ID: Record<string, Site> = Object.fromEntries(SITES.map((s) => [s.id, s]));
export const ALL_FENCES: Geofence[] = SITES.flatMap((s) => s.geofences);
export const FENCE_BY_ID: Record<string, Geofence> = Object.fromEntries(ALL_FENCES.map((f) => [f.id, f]));

export function routeOf(vehicle: Vehicle): RouteDef {
  return SITE_BY_ID[vehicle.siteId].routes.find((r) => r.id === vehicle.routeId)!;
}
export const modelOf = (vehicle: Vehicle) => MODEL_BY_ID[vehicle.modelId];
export const hasSignal = (vehicle: Vehicle, s: SignalKey) => modelOf(vehicle).signals.includes(s);
