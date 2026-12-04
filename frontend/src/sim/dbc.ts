/**
 * DEMO signal mapping register (brief §8), structured like a DBC file.
 *
 * Network split follows the reference J1939-EV architecture: a high-speed
 * powertrain subnet, a low-speed body subnet and a dedicated charging subnet.
 * Standard J1939 PGNs (CCVS1, VDHR, DM1) use their published layouts;
 * battery/motor messages use proprietary PGNs (PropB, 0xFFxx) as an OEM would,
 * and the DC charging link follows the GB/T 27930-style message set used by
 * Bharat DC-001 chargers. ALL scaling here is demo mapping pending the OEM DBC.
 */
import type { SignalKey } from '@/domain/types';

export type Subnet = 'PT' | 'BODY' | 'CHG';
export type Validation = 'Validated (sample log)' | 'Decoded – awaiting OEM sign-off' | 'Pending OEM definition';

export interface SubnetDef { id: Subnet; name: string; bitrate: number; description: string }

export const SUBNETS: SubnetDef[] = [
  { id: 'PT', name: 'PT-CAN · High-speed powertrain', bitrate: 500_000, description: 'VCU, motor controller/inverter and BMS. Fast control traffic (10–100 ms).' },
  { id: 'BODY', name: 'BODY-CAN · Low-speed body', bitrate: 250_000, description: 'Instrument cluster, DC-DC converter, thermal management. 100–1000 ms traffic.' },
  { id: 'CHG', name: 'CHG-CAN · Charging link', bitrate: 250_000, description: 'BMS ↔ charger handshake and charge control. Active only while a charger is connected.' },
];

export interface EcuDef { sa: number; name: string; short: string; subnet: Subnet[] }

export const ECUS: EcuDef[] = [
  { sa: 0x27, name: 'Vehicle Control Unit', short: 'VCU', subnet: ['PT', 'BODY'] },
  { sa: 0xef, name: 'Motor Controller / Inverter', short: 'MCU', subnet: ['PT'] },
  { sa: 0xf3, name: 'Battery Management System', short: 'BMS', subnet: ['PT'] },
  { sa: 0xf4, name: 'BMS (charging interface)', short: 'BMS-C', subnet: ['CHG'] },
  { sa: 0x56, name: 'Off-board DC Charger', short: 'CHGR', subnet: ['CHG'] },
  { sa: 0xe5, name: 'On-board Charger', short: 'OBC', subnet: ['PT'] },
  { sa: 0x17, name: 'Instrument Cluster', short: 'IC', subnet: ['BODY'] },
  { sa: 0x8a, name: 'DC-DC Converter', short: 'DCDC', subnet: ['BODY'] },
  { sa: 0x2a, name: 'Thermal Management', short: 'TMS', subnet: ['BODY'] },
  { sa: 0x4a, name: 'Cognecto Telematics (listen-only)', short: 'TCU', subnet: ['PT', 'BODY', 'CHG'] },
];
export const ECU_BY_SA: Record<number, EcuDef> = Object.fromEntries(ECUS.map((e) => [e.sa, e]));

export interface SignalDef {
  name: string;
  key?: SignalKey;
  startBit: number;
  length: number;
  factor: number;
  offset: number;
  signed?: boolean;
  unit: string;
  min: number;
  max: number;
  enumMap?: Record<number, string>;
  availability: string;
  validation: Validation;
  spn?: number;
  comment?: string;
}

export interface MessageDef {
  key: string;
  name: string;
  pgn: number;
  priority: number;
  sa: number;
  da?: number;
  subnet: Subnet;
  cycleMs: number;
  timeoutMs: number;
  standard: 'SAE J1939-71' | 'SAE J1939-73' | 'Proprietary (PropB)' | 'GB/T 27930-style';
  docRef: string;
  signals: SignalDef[];
  chargingOnly?: boolean;
}

const V: Validation = 'Validated (sample log)';
const D: Validation = 'Decoded – awaiting OEM sign-off';
const P: Validation = 'Pending OEM definition';
const ALWAYS = 'Key-on, driving, charging';

export const MESSAGES: MessageDef[] = [
  {
    key: 'VCU_Status', name: 'VCU Vehicle Status', pgn: 0xff01, priority: 3, sa: 0x27, subnet: 'PT', cycleMs: 100, timeoutMs: 500,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §2.1 (demo)',
    signals: [
      { name: 'VehicleState', key: 'vehicleState', startBit: 0, length: 4, factor: 1, offset: 0, unit: '', min: 0, max: 15, enumMap: { 0: 'OFF', 1: 'ACC', 2: 'READY', 3: 'DRIVE', 4: 'CHARGING', 15: 'UNKNOWN' }, availability: 'Key-on', validation: V },
      { name: 'DriveMode', key: 'driveMode', startBit: 4, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'ECO', 1: 'NORMAL', 2: 'POWER' }, availability: 'Key-on', validation: V },
      { name: 'ReadyToDrive', key: 'readyToDrive', startBit: 6, length: 1, factor: 1, offset: 0, unit: '', min: 0, max: 1, availability: 'Key-on', validation: V },
      { name: 'GearPosition', startBit: 8, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'N', 1: 'D', 2: 'R' }, availability: 'Key-on', validation: D, comment: 'Not used in demo dashboards' },
      { name: 'PayloadDetected', startBit: 10, length: 1, factor: 1, offset: 0, unit: '', min: 0, max: 1, availability: 'Unknown', validation: P, comment: 'Not promised – OEM to confirm sensor exists (brief §11)' },
    ],
  },
  {
    key: 'CCVS1', name: 'Cruise Control/Vehicle Speed 1', pgn: 65265, priority: 6, sa: 0x27, subnet: 'PT', cycleMs: 100, timeoutMs: 500,
    standard: 'SAE J1939-71', docRef: 'J1939-71 PGN 65265',
    signals: [
      { name: 'WheelBasedVehicleSpeed', key: 'speed', spn: 84, startBit: 8, length: 16, factor: 1 / 256, offset: 0, unit: 'km/h', min: 0, max: 250.996, availability: ALWAYS, validation: V },
      { name: 'ParkingBrakeSwitch', spn: 70, startBit: 2, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'Released', 1: 'Set' }, availability: 'Key-on', validation: V },
    ],
  },
  {
    key: 'VDHR', name: 'High Resolution Vehicle Distance', pgn: 65217, priority: 6, sa: 0x27, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'SAE J1939-71', docRef: 'J1939-71 PGN 65217',
    signals: [
      { name: 'HRTotalVehicleDistance', key: 'odometer', spn: 917, startBit: 0, length: 32, factor: 0.005, offset: 0, unit: 'km', min: 0, max: 21055406, availability: 'Key-on', validation: V },
      { name: 'HRTripDistance', spn: 918, startBit: 32, length: 32, factor: 0.005, offset: 0, unit: 'km', min: 0, max: 21055406, availability: 'Key-on', validation: D, comment: 'Trip reset behaviour to be confirmed' },
    ],
  },
  {
    key: 'VCU_Energy', name: 'VCU Energy Counters', pgn: 0xff02, priority: 6, sa: 0x27, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §2.4 (demo)',
    signals: [
      { name: 'CumRegenEnergy', key: 'cumRegen', startBit: 0, length: 32, factor: 0.01, offset: 0, unit: 'kWh', min: 0, max: 42949672, availability: 'Key-on', validation: V },
    ],
  },
  {
    key: 'MCU_Fast', name: 'Motor Controller Fast Data', pgn: 0xff10, priority: 3, sa: 0xef, subnet: 'PT', cycleMs: 10, timeoutMs: 100,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §3.1 (demo)',
    signals: [
      { name: 'MotorSpeed', key: 'motorRpm', startBit: 0, length: 16, factor: 1, offset: 0, signed: true, unit: 'rpm', min: -12000, max: 12000, availability: 'Ready / drive', validation: V },
      { name: 'MotorTorque', key: 'motorTorque', startBit: 16, length: 16, factor: 0.1, offset: 0, signed: true, unit: 'Nm', min: -3000, max: 3000, availability: 'Ready / drive', validation: V },
      { name: 'DCBusVoltage', key: 'dcBusV', startBit: 32, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 1000, availability: 'Ready / drive', validation: V },
      { name: 'DCBusCurrent', key: 'dcBusI', startBit: 48, length: 16, factor: 0.1, offset: 0, signed: true, unit: 'A', min: -1000, max: 1000, availability: 'Ready / drive', validation: D },
    ],
  },
  {
    key: 'MCU_Temps', name: 'Motor Controller Temperatures', pgn: 0xff11, priority: 6, sa: 0xef, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §3.2 (demo)',
    signals: [
      { name: 'MotorTemp', key: 'motorTemp', startBit: 0, length: 8, factor: 1, offset: -40, unit: '°C', min: -40, max: 210, availability: 'Key-on', validation: V },
      { name: 'InverterTemp', key: 'inverterTemp', startBit: 8, length: 8, factor: 1, offset: -40, unit: '°C', min: -40, max: 210, availability: 'Key-on', validation: V },
      { name: 'DerateActive', startBit: 16, length: 1, factor: 1, offset: 0, unit: '', min: 0, max: 1, availability: 'Key-on', validation: D },
    ],
  },
  {
    key: 'BMS_Pack', name: 'BMS Pack Status', pgn: 0xff20, priority: 3, sa: 0xf3, subnet: 'PT', cycleMs: 100, timeoutMs: 500,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §4.1 (demo)',
    signals: [
      { name: 'PackVoltage', key: 'packV', startBit: 0, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 1000, availability: ALWAYS, validation: V },
      { name: 'PackCurrent', key: 'packI', startBit: 16, length: 16, factor: 0.1, offset: 0, signed: true, unit: 'A', min: -1500, max: 1500, availability: ALWAYS, validation: V, comment: 'Sign: + discharge / − charge (confirmed with sample log)' },
      { name: 'SOC', key: 'soc', startBit: 32, length: 8, factor: 0.4, offset: 0, unit: '%', min: 0, max: 100, availability: ALWAYS, validation: V },
      { name: 'ChgDchgState', startBit: 40, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'Idle', 1: 'Discharge', 2: 'Charge' }, availability: ALWAYS, validation: V },
    ],
  },
  {
    key: 'BMS_Temps', name: 'BMS Temperatures', pgn: 0xff21, priority: 6, sa: 0xf3, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §4.2 (demo)',
    signals: [
      { name: 'TempMax', key: 'battTmax', startBit: 0, length: 8, factor: 1, offset: -40, unit: '°C', min: -40, max: 125, availability: ALWAYS, validation: V },
      { name: 'TempMin', key: 'battTmin', startBit: 8, length: 8, factor: 1, offset: -40, unit: '°C', min: -40, max: 125, availability: ALWAYS, validation: V },
      { name: 'TempAvg', key: 'battTavg', startBit: 16, length: 8, factor: 1, offset: -40, unit: '°C', min: -40, max: 125, availability: ALWAYS, validation: V },
      { name: 'NumTempSensors', key: 'battSensors', startBit: 24, length: 8, factor: 1, offset: 0, unit: '', min: 0, max: 255, availability: ALWAYS, validation: V },
      { name: 'MaxTempSensorId', startBit: 32, length: 8, factor: 1, offset: 0, unit: '', min: 0, max: 255, availability: ALWAYS, validation: D },
    ],
  },
  {
    key: 'BMS_Health', name: 'BMS Health & Energy', pgn: 0xff22, priority: 6, sa: 0xf3, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §4.3 (demo)',
    signals: [
      { name: 'SOH', key: 'soh', startBit: 0, length: 8, factor: 0.4, offset: 0, unit: '%', min: 0, max: 100, availability: ALWAYS, validation: V, comment: 'OEM-reported. Not inferred by Cognecto.' },
      { name: 'EnergyRemaining', key: 'energyRemaining', startBit: 8, length: 16, factor: 0.1, offset: 0, unit: 'kWh', min: 0, max: 6553, availability: ALWAYS, validation: V },
      { name: 'IsolationResistance', key: 'isolation', startBit: 24, length: 16, factor: 1, offset: 0, unit: 'kΩ', min: 0, max: 65000, availability: 'Key-on', validation: D },
      { name: 'BmsFaultLevel', startBit: 40, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'None', 1: 'Level 1', 2: 'Level 2', 3: 'Level 3' }, availability: ALWAYS, validation: P, comment: 'Severity meaning pending OEM documentation' },
    ],
  },
  {
    key: 'BMS_Energy', name: 'BMS Energy Counters', pgn: 0xff23, priority: 6, sa: 0xf3, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §4.4 (demo)',
    signals: [
      { name: 'CumDischargeEnergy', key: 'cumDischarge', startBit: 0, length: 32, factor: 0.1, offset: 0, unit: 'kWh', min: 0, max: 429496729, availability: ALWAYS, validation: V },
      { name: 'CumChargeEnergy', key: 'cumCharge', startBit: 32, length: 32, factor: 0.1, offset: 0, unit: 'kWh', min: 0, max: 429496729, availability: ALWAYS, validation: V },
    ],
  },
  {
    key: 'DM1', name: 'DM1 Active Diagnostic Trouble Codes', pgn: 65226, priority: 6, sa: 0xf3, subnet: 'PT', cycleMs: 1000, timeoutMs: 3000,
    standard: 'SAE J1939-73', docRef: 'J1939-73 DM1 (each ECU broadcasts its own)',
    signals: [
      { name: 'AmberWarningLamp', spn: 624, startBit: 2, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'Off', 1: 'On' }, availability: 'Key-on', validation: V },
      { name: 'RedStopLamp', spn: 623, startBit: 4, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 3, enumMap: { 0: 'Off', 1: 'On' }, availability: 'Key-on', validation: V },
      { name: 'DTC1_SPN_Lo16', spn: 1214, startBit: 16, length: 16, factor: 1, offset: 0, unit: '', min: 0, max: 65535, availability: 'Key-on', validation: V, comment: 'SPN bits 0–15' },
      { name: 'DTC1_FMI', spn: 1215, startBit: 32, length: 5, factor: 1, offset: 0, unit: '', min: 0, max: 31, availability: 'Key-on', validation: V },
      { name: 'DTC1_SPN_Hi3', spn: 1214, startBit: 37, length: 3, factor: 1, offset: 0, unit: '', min: 0, max: 7, availability: 'Key-on', validation: V, comment: 'SPN bits 16–18' },
      { name: 'DTC1_OC', spn: 1216, startBit: 40, length: 7, factor: 1, offset: 0, unit: '', min: 0, max: 126, availability: 'Key-on', validation: V },
    ],
  },
  {
    key: 'OBC_Status', name: 'On-board Charger Status', pgn: 0xff30, priority: 6, sa: 0xe5, subnet: 'PT', cycleMs: 100, timeoutMs: 500,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §5.1 (demo)', chargingOnly: true,
    signals: [
      { name: 'ChargeState', key: 'chargeState', startBit: 0, length: 3, factor: 1, offset: 0, unit: '', min: 0, max: 7, enumMap: { 0: 'NOT_CHARGING', 1: 'CHARGING', 2: 'COMPLETE', 3: 'FAULT', 7: 'UNKNOWN' }, availability: 'Plugged-in', validation: V },
      { name: 'OutputVoltage', key: 'chargeV', startBit: 8, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 1000, availability: 'Plugged-in', validation: V },
      { name: 'OutputCurrent', key: 'chargeI', startBit: 24, length: 16, factor: 0.1, offset: 0, unit: 'A', min: 0, max: 200, availability: 'Plugged-in', validation: V },
      { name: 'ACInputVoltage', startBit: 40, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 500, availability: 'Plugged-in', validation: D },
    ],
  },
  {
    key: 'BCL', name: 'Battery Charging Demand (BCL)', pgn: 0x1000, priority: 6, sa: 0xf4, da: 0x56, subnet: 'CHG', cycleMs: 50, timeoutMs: 1000,
    standard: 'GB/T 27930-style', docRef: 'Charger protocol – BCL', chargingOnly: true,
    signals: [
      { name: 'VoltageDemand', startBit: 0, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 1000, availability: 'DC charging', validation: V },
      { name: 'CurrentDemand', startBit: 16, length: 16, factor: 0.1, offset: -400, unit: 'A', min: -400, max: 0, availability: 'DC charging', validation: V, comment: 'GB/T convention: negative offset' },
      { name: 'ChargingMode', startBit: 32, length: 8, factor: 1, offset: 0, unit: '', min: 1, max: 2, enumMap: { 1: 'Constant voltage', 2: 'Constant current' }, availability: 'DC charging', validation: V },
    ],
  },
  {
    key: 'BCS', name: 'Battery Charging Status (BCS)', pgn: 0x1100, priority: 7, sa: 0xf4, da: 0x56, subnet: 'CHG', cycleMs: 250, timeoutMs: 5000,
    standard: 'GB/T 27930-style', docRef: 'Charger protocol – BCS', chargingOnly: true,
    signals: [
      { name: 'MeasuredChargeVoltage', key: 'chargeV', startBit: 0, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 1000, availability: 'DC charging', validation: V },
      { name: 'MeasuredChargeCurrent', key: 'chargeI', startBit: 16, length: 16, factor: 0.1, offset: -400, unit: 'A', min: -400, max: 0, availability: 'DC charging', validation: V },
      { name: 'CurrentSOC', startBit: 40, length: 8, factor: 1, offset: 0, unit: '%', min: 0, max: 100, availability: 'DC charging', validation: V },
      { name: 'EstRemainingTime', startBit: 48, length: 16, factor: 1, offset: 0, unit: 'min', min: 0, max: 600, availability: 'DC charging', validation: D, comment: 'BMS estimate; shown only as estimate' },
    ],
  },
  {
    key: 'CCS', name: 'Charger Charging Status (CCS)', pgn: 0x1200, priority: 6, sa: 0x56, da: 0xf4, subnet: 'CHG', cycleMs: 50, timeoutMs: 1000,
    standard: 'GB/T 27930-style', docRef: 'Charger protocol – CCS', chargingOnly: true,
    signals: [
      { name: 'OutputVoltage', startBit: 0, length: 16, factor: 0.1, offset: 0, unit: 'V', min: 0, max: 1000, availability: 'DC charging', validation: V },
      { name: 'OutputCurrent', startBit: 16, length: 16, factor: 0.1, offset: -400, unit: 'A', min: -400, max: 0, availability: 'DC charging', validation: V },
      { name: 'CumChargingTime', startBit: 32, length: 16, factor: 1, offset: 0, unit: 'min', min: 0, max: 600, availability: 'DC charging', validation: V },
      { name: 'ChargingPermitted', key: 'chargeState', startBit: 48, length: 2, factor: 1, offset: 0, unit: '', min: 0, max: 1, enumMap: { 0: 'Paused', 1: 'Permitted' }, availability: 'DC charging', validation: V },
    ],
  },
  {
    key: 'IC_Status', name: 'Instrument Cluster Status', pgn: 0xff40, priority: 6, sa: 0x17, subnet: 'BODY', cycleMs: 500, timeoutMs: 2000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §6.1 (demo)',
    signals: [
      { name: 'DisplayedRange', startBit: 0, length: 16, factor: 0.1, offset: 0, unit: 'km', min: 0, max: 1000, availability: 'Key-on', validation: P, comment: 'OEM range estimate – method unknown; not displayed until confirmed' },
      { name: 'OperatorIdPresent', startBit: 16, length: 1, factor: 1, offset: 0, unit: '', min: 0, max: 1, availability: 'Unknown', validation: P, comment: 'Driver ID not promised (brief §11)' },
    ],
  },
  {
    key: 'DCDC_Status', name: 'DC-DC Converter Status', pgn: 0xff41, priority: 6, sa: 0x8a, subnet: 'BODY', cycleMs: 100, timeoutMs: 500,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §6.2 (demo)',
    signals: [
      { name: 'LVOutputVoltage', key: 'lvVoltage', startBit: 0, length: 16, factor: 0.01, offset: 0, unit: 'V', min: 0, max: 40, availability: 'Key-on', validation: V },
      { name: 'LVOutputCurrent', startBit: 16, length: 16, factor: 0.1, offset: 0, unit: 'A', min: 0, max: 300, availability: 'Key-on', validation: D },
    ],
  },
  {
    key: 'TMS_Status', name: 'Thermal Management Status', pgn: 0xff42, priority: 6, sa: 0x2a, subnet: 'BODY', cycleMs: 1000, timeoutMs: 3000,
    standard: 'Proprietary (PropB)', docRef: 'OEM-DBC v0.3 §6.3 (demo)',
    signals: [
      { name: 'CoolantInletTemp', key: 'coolantTemp', startBit: 0, length: 8, factor: 1, offset: -40, unit: '°C', min: -40, max: 125, availability: 'Key-on', validation: V },
      { name: 'ChillerActive', startBit: 8, length: 1, factor: 1, offset: 0, unit: '', min: 0, max: 1, availability: 'Key-on', validation: D },
      { name: 'PumpDuty', startBit: 16, length: 8, factor: 0.4, offset: 0, unit: '%', min: 0, max: 100, availability: 'Key-on', validation: D },
    ],
  },
];

export const MESSAGE_BY_KEY: Record<string, MessageDef> = Object.fromEntries(MESSAGES.map((m) => [m.key, m]));

/** Bus load estimate from the catalogue for a model's message list (extended frames, worst-case stuffing). */
export function busLoadPct(messageKeys: string[], subnet: Subnet, charging: boolean): number {
  const net = SUBNETS.find((s) => s.id === subnet)!;
  let bitsPerSec = 0;
  for (const k of messageKeys) {
    const m = MESSAGE_BY_KEY[k];
    if (!m || m.subnet !== subnet) continue;
    if (m.chargingOnly && !charging) continue;
    bitsPerSec += 160 * (1000 / m.cycleMs);
  }
  return (bitsPerSec / net.bitrate) * 100;
}
