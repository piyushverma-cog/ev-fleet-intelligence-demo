/**
 * Core domain types.
 *
 * Every value the UI shows is tagged with where it came from (brief §15):
 *   CAN  – decoded directly from a CAN/ECU signal
 *   GPS  – reported by the telematics GPS
 *   CALC – derived by Cognecto from CAN/GPS/time (method is always shown)
 *   NA   – not exposed by this vehicle model / pending OEM signal mapping
 */
export type Source = 'CAN' | 'GPS' | 'CALC' | 'NA';

export interface LatLng { lat: number; lng: number }

/** Physical operating mode inside the simulator (ground truth, never shown directly). */
export type VehicleMode = 'DRIVING' | 'STOPPED' | 'CHARGING' | 'CHARGE_COMPLETE' | 'OFF';

/** Fleet-level availability status as shown to the user (brief §4.7). */
export type FleetStatus = 'RUNNING' | 'STOPPED' | 'CHARGING' | 'FAULT' | 'OFFLINE' | 'UNKNOWN';

/** Data freshness derived from last valid device message (brief §4.1). */
export type Freshness = 'LIVE' | 'DELAYED' | 'OFFLINE';

/** VCU vehicle state enumeration (demo OEM mapping). */
export type VcuState = 'OFF' | 'ACC' | 'READY' | 'DRIVE' | 'CHARGING' | 'UNKNOWN';
export type DriveMode = 'ECO' | 'NORMAL' | 'POWER';
export type ChargingState = 'CHARGING' | 'NOT_CHARGING' | 'COMPLETE' | 'FAULT' | 'UNKNOWN';

/** Signal keys the platform knows how to use. A vehicle model exposes a subset. */
export type SignalKey =
  | 'soc' | 'soh' | 'packV' | 'packI' | 'battTmax' | 'battTmin' | 'battTavg' | 'battSensors'
  | 'speed' | 'odometer' | 'vehicleState' | 'driveMode' | 'readyToDrive'
  | 'motorRpm' | 'motorTorque' | 'motorTemp' | 'inverterTemp' | 'dcBusV' | 'dcBusI'
  | 'energyRemaining' | 'cumDischarge' | 'cumCharge' | 'cumRegen'
  | 'chargeV' | 'chargeI' | 'chargeState' | 'isolation' | 'lvVoltage' | 'coolantTemp';

export type GeofenceKind = 'charging' | 'loading' | 'dump' | 'workshop' | 'parking' | 'gate' | 'stop';

export interface Geofence { id: string; name: string; kind: GeofenceKind; polygon: LatLng[]; center: LatLng }

export interface RouteStop { idx: number; name: string; dwellSec: [number, number]; aux?: number }

export interface RouteDef {
  id: string;
  name: string;
  points: LatLng[]; // closed loop; points[0] is the charging/parking bay entry
  stops: RouteStop[];
  /** grade as a function of loop fraction (positive = uphill) */
  gradeLoaded: number;
  gradeEmpty: number;
  /** loop fraction range during which the vehicle carries payload */
  loadedFrom: number;
  loadedTo: number;
  /**
   * Optional pit ramps as [fromFraction, toFraction, grade]. When given, the grade is the ramp grade
   * inside a ramp and level elsewhere (climb and descent cancel over a lap, as on a real haul loop).
   */
  ramps?: [number, number, number][];
  /** loop fraction ranges with poor cellular coverage (data drop-outs) */
  poorCoverage?: [number, number][];
}

export interface Site {
  id: string;
  name: string;
  short: string;
  location: string;
  center: LatLng;
  zoom: number;
  geofences: Geofence[];
  routes: RouteDef[];
  chargingBay: LatLng;
  workshop: LatLng;
}

export interface VehicleModel {
  id: string;
  name: string;
  type: 'Dumper' | 'Loader' | 'Shuttle';
  chemistry: 'LFP' | 'NMC';
  cellsSeries: number;
  nominalKwh: number;
  /** OEM-confirmed usable energy. null = not supplied → range is not calculated. */
  usableKwh: number | null;
  packResistance: number;
  massKg: number;
  payloadKg: number;
  vmaxKmh: number;
  vmaxLoadedKmh: number;
  chargeKw: number;
  chargeInterface: 'DC (GB/T-style)' | 'AC On-board charger';
  auxKw: number;
  wheelRadiusM: number;
  gearRatio: number;
  maxTorqueNm: number;
  signals: SignalKey[];
  messages: string[];
  battSensors: number;
}

export type Scenario = 'normal' | 'maintenance' | 'offline' | 'delayed' | 'inverterFault' | 'thermalSpread';

export interface Vehicle {
  id: string;
  name: string;
  modelId: string;
  siteId: string;
  routeId: string;
  regNo: string;
  deviceId: string;
  firmware: string;
  commissioned: string;
  scenario: Scenario;
  sohPct: number;
  phase: number; // start offset on loop (0-1)
}

/**
 * One decoded telemetry record as the backend would store it (brief §9).
 * Fields are null when the vehicle model does not expose the signal.
 */
export interface Telemetry {
  t: number;
  vehicleId: string;
  vcuState: VcuState | null;
  driveMode: DriveMode | null;
  soc: number | null;
  soh: number | null;
  packV: number | null;
  packI: number | null; // + discharge / − charge (demo sign convention, "confirmed")
  powerKw: number | null; // CALC: V × I
  battTmax: number | null;
  battTmin: number | null;
  battTavg: number | null;
  speed: number | null; // CAN wheel-based speed
  gpsSpeed: number;
  odometer: number | null;
  motorRpm: number | null;
  motorTorque: number | null;
  motorTemp: number | null;
  inverterTemp: number | null;
  energyRemaining: number | null;
  cumDischarge: number | null;
  cumCharge: number | null;
  cumRegen: number | null;
  chargeState: ChargingState | null;
  chargeV: number | null;
  chargeI: number | null;
  chargeKw: number | null;
  lat: number;
  lng: number;
  heading: number;
  fence: string | null;
  activeDtcs: string[];
}

export type DtcSeverity = 'Critical' | 'Warning' | 'Info' | 'Unclassified';

export interface DtcDef {
  key: string;
  ecu: 'BMS' | 'VCU' | 'MCU' | 'Charger' | 'OBC';
  spn: number;
  fmi: number;
  /** OEM-supplied description. null → "Pending OEM description". */
  description: string | null;
  /** OEM severity mapping. 'Unclassified' when OEM has not supplied it. */
  severity: DtcSeverity;
  lamp: 'AWL' | 'RSL' | 'MIL' | 'PL' | null;
}

export interface DtcRecord {
  id: string;
  vehicleId: string;
  def: DtcDef;
  firstSeen: number;
  lastSeen: number;
  occurrences: number;
  active: boolean;
  /** ±minute snapshot captured around first occurrence (feature: fault freeze-frame) */
  snapshot: Telemetry[];
}

export interface Trip {
  id: string;
  vehicleId: string;
  start: number;
  end: number;
  startOdo: number | null;
  endOdo: number | null;
  distanceKm: number;
  distanceSource: 'CAN odometer' | 'GPS';
  gpsDistanceKm: number;
  energyKwh: number | null;
  energyBasis: string;
  regenKwh: number | null;
  socStart: number | null;
  socEnd: number | null;
  maxSpeed: number;
  startFence: string | null;
  endFence: string | null;
  coveragePct: number;
}

export interface ChargingSession {
  id: string;
  vehicleId: string;
  start: number;
  end: number | null;
  socStart: number | null;
  socEnd: number | null;
  energyAddedKwh: number | null;
  energyBasis: string;
  peakKw: number;
  avgKw: number;
  status: 'COMPLETE' | 'INTERRUPTED' | 'IN_PROGRESS';
  faultKey?: string;
  bay: string;
  interface: string;
}

export interface DailyStats {
  day: string; // yyyy-mm-dd IST
  vehicleId: string;
  distanceKm: number;
  gpsDistanceKm: number;
  energyOutKwh: number;
  energyInKwh: number;
  regenKwh: number;
  stationaryKwh: number;
  minutes: { operating: number; moving: number; stopped: number; charging: number; off: number; noData: number };
  expected: number;
  received: number;
  trips: number;
  sessions: number;
  faults: number;
  socMin: number | null;
  tSpreadMax: number | null;
  energyCoverage: number; // % of minutes with valid energy data
}

export interface FenceVisit { id: string; vehicleId: string; fenceId: string; enter: number; exit: number | null }

export type AlertKind = 'LOW_SOC' | 'HIGH_BATT_TEMP' | 'HIGH_MOTOR_TEMP' | 'HIGH_INVERTER_TEMP' | 'DTC' | 'CHARGE_INTERRUPTED' | 'DEVICE_OFFLINE' | 'ENERGY_ANOMALY';
export type AlertState = 'ACTIVE' | 'ACKNOWLEDGED' | 'CLEARED';

export interface AlertAudit { t: number; actor: string; action: string; note?: string }

export interface AlertRecord {
  id: string;
  vehicleId: string;
  kind: AlertKind;
  title: string;
  detail: string;
  severity: DtcSeverity;
  raisedAt: number;
  clearedAt: number | null;
  state: AlertState;
  conditionActive: boolean;
  category: 'Vehicle signal' | 'ECU fault' | 'Connectivity' | 'Analytics';
  audit: AlertAudit[];
}
