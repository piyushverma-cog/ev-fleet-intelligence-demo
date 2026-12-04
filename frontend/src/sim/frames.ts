/**
 * Encodes the live simulated state into J1939 CAN frames using the DBC
 * catalogue, so the Live CAN Console shows real bit-level encodings that
 * decode back through the same signal definitions.
 */
import type { Telemetry } from '@/domain/types';
import type { VehicleRuntime } from './engine';
import { MESSAGE_BY_KEY, type MessageDef, type Subnet } from './dbc';
import { buildId, encodeDtc, packSignal } from './j1939';
import { DTCS } from './dtc';

export interface CanFrame {
  t: number;
  subnet: Subnet;
  id: number;
  data: Uint8Array;
  msgKey: string | null; // null → transport-protocol frame
  label: string;
}

const ECU_SA: Record<string, number> = { BMS: 0xf3, VCU: 0x27, MCU: 0xef, Charger: 0x56, OBC: 0xe5 };

function values(key: string, tel: Telemetry, r: VehicleRuntime): Record<string, number> {
  const st = r.st;
  const chargingDc = st.mode === 'CHARGING' && r.model.chargeInterface.startsWith('DC');
  switch (key) {
    case 'VCU_Status':
      return { VehicleState: { OFF: 0, ACC: 1, READY: 2, DRIVE: 3, CHARGING: 4, UNKNOWN: 15 }[tel.vcuState ?? 'UNKNOWN'], DriveMode: { ECO: 0, NORMAL: 1, POWER: 2 }[tel.driveMode ?? 'NORMAL'], ReadyToDrive: tel.vcuState === 'READY' || tel.vcuState === 'DRIVE' ? 1 : 0, GearPosition: st.speed > 0.5 ? 1 : 0, PayloadDetected: 0 };
    case 'CCVS1':
      return { WheelBasedVehicleSpeed: tel.speed ?? 0, ParkingBrakeSwitch: st.speed < 0.5 ? 1 : 0 };
    case 'VDHR':
      return { HRTotalVehicleDistance: tel.odometer ?? 0, HRTripDistance: (tel.odometer ?? 0) % 1000 };
    case 'VCU_Energy':
      return { CumRegenEnergy: tel.cumRegen ?? 0 };
    case 'MCU_Fast':
      return { MotorSpeed: tel.motorRpm ?? 0, MotorTorque: tel.motorTorque ?? 0, DCBusVoltage: (tel.packV ?? 0) - 1.2, DCBusCurrent: st.mode === 'DRIVING' || st.mode === 'STOPPED' ? (tel.packI ?? 0) * 0.97 : 0 };
    case 'MCU_Temps':
      return { MotorTemp: tel.motorTemp ?? 0, InverterTemp: tel.inverterTemp ?? 0, DerateActive: (tel.inverterTemp ?? 0) > 84 ? 1 : 0 };
    case 'BMS_Pack':
      return { PackVoltage: tel.packV ?? 0, PackCurrent: tel.packI ?? 0, SOC: tel.soc ?? 0, ChgDchgState: (tel.packI ?? 0) > 1 ? 1 : (tel.packI ?? 0) < -1 ? 2 : 0 };
    case 'BMS_Temps':
      return { TempMax: tel.battTmax ?? 0, TempMin: tel.battTmin ?? 0, TempAvg: tel.battTavg ?? 0, NumTempSensors: r.model.battSensors, MaxTempSensorId: 1 + (r.slot * 5) % r.model.battSensors };
    case 'BMS_Health':
      return { SOH: tel.soh ?? 0, EnergyRemaining: tel.energyRemaining ?? 0, IsolationResistance: tel.activeDtcs.includes('BMS_ISO_LOW') ? 380 : 2600, BmsFaultLevel: 0 };
    case 'BMS_Energy':
      return { CumDischargeEnergy: tel.cumDischarge ?? 0, CumChargeEnergy: tel.cumCharge ?? 0 };
    case 'OBC_Status':
      return { ChargeState: { NOT_CHARGING: 0, CHARGING: 1, COMPLETE: 2, FAULT: 3, UNKNOWN: 7 }[tel.chargeState ?? 'UNKNOWN'], OutputVoltage: tel.chargeV ?? 0, OutputCurrent: tel.chargeI ?? 0, ACInputVoltage: 412 };
    case 'BCL':
      return { VoltageDemand: (tel.packV ?? 0) + 8, CurrentDemand: -(tel.chargeI ?? 0) * 1.02, ChargingMode: (tel.soc ?? 0) > 85 ? 1 : 2 };
    case 'BCS':
      return { MeasuredChargeVoltage: tel.chargeV ?? 0, MeasuredChargeCurrent: -(tel.chargeI ?? 0), CurrentSOC: Math.round(tel.soc ?? 0), EstRemainingTime: chargingDc ? Math.max(1, Math.round(((92 - (tel.soc ?? 0)) / 100) * r.model.nominalKwh / Math.max(1, tel.chargeKw ?? 1) * 60)) : 0 };
    case 'CCS':
      return { OutputVoltage: tel.chargeV ?? 0, OutputCurrent: -(tel.chargeI ?? 0), CumChargingTime: Math.round(st.chargeElapsed / 60), ChargingPermitted: 1 };
    case 'IC_Status':
      return { DisplayedRange: 0, OperatorIdPresent: 0 };
    case 'DCDC_Status':
      return { LVOutputVoltage: st.mode === 'OFF' ? 25.4 : 27.6, LVOutputCurrent: st.mode === 'OFF' ? 3 : 42 };
    case 'TMS_Status':
      return { CoolantInletTemp: Math.round((tel.battTavg ?? 30) - 4), ChillerActive: (tel.battTavg ?? 0) > 34 ? 1 : 0, PumpDuty: st.mode === 'OFF' ? 0 : 60 };
    default:
      return {};
  }
}

function isActive(m: MessageDef, r: VehicleRuntime): boolean {
  const mode = r.st.mode;
  if (mode === 'OFF' && m.subnet !== 'BODY' && !m.key.startsWith('BMS') && m.key !== 'DM1') return false;
  if (m.chargingOnly) {
    if (m.key === 'OBC_Status') return mode === 'CHARGING' || mode === 'CHARGE_COMPLETE';
    return mode === 'CHARGING' && r.model.chargeInterface.startsWith('DC');
  }
  return true;
}

export function encodeMessage(m: MessageDef, vals: Record<string, number>): Uint8Array {
  const data = new Uint8Array(8).fill(0xff);
  for (const s of m.signals) {
    if (vals[s.name] === undefined) continue;
    packSignal(data, s, vals[s.name]);
  }
  return data;
}

/** Generator with per-message cycle timers. Call `poll(now)` repeatedly. */
export class FrameGenerator {
  private next = new Map<string, number>();
  constructor(private r: VehicleRuntime) {}

  poll(now: number, tel: Telemetry): CanFrame[] {
    const out: CanFrame[] = [];
    for (const key of this.r.model.messages) {
      const m = MESSAGE_BY_KEY[key];
      if (!m || !isActive(m, this.r)) continue;
      let due = this.next.get(key) ?? now - (now % m.cycleMs);
      if (now - due > 1000) due = now - (now % m.cycleMs); // tab was hidden – resync
      while (due <= now) {
        const jitter = (Math.random() - 0.5) * Math.min(2, m.cycleMs * 0.05);
        if (key === 'DM1') out.push(...this.dm1(due + jitter, tel));
        else {
          const data = encodeMessage(m, values(key, tel, this.r));
          out.push({ t: due + jitter, subnet: m.subnet, id: buildId(m.priority, m.pgn, m.sa, m.da), data, msgKey: key, label: m.name });
        }
        due += m.cycleMs;
      }
      this.next.set(key, due);
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /** DM1 per ECU. One DTC fits a single frame; several use BAM transport (TP.CM + TP.DT). */
  private dm1(t: number, tel: Telemetry): CanFrame[] {
    const m = MESSAGE_BY_KEY.DM1;
    const byEcu = new Map<number, string[]>();
    for (const k of tel.activeDtcs) {
      const d = DTCS[k];
      if (!d || d.ecu === 'Charger') continue;
      const sa = ECU_SA[d.ecu];
      byEcu.set(sa, [...(byEcu.get(sa) ?? []), k]);
    }
    if (!byEcu.size) byEcu.set(0xf3, []);
    const frames: CanFrame[] = [];
    for (const [sa, keys] of byEcu) {
      const anyAmber = keys.some((k) => DTCS[k].lamp === 'AWL');
      const lamp = anyAmber ? 0b0000_0100 : 0;
      const dtcBytes = keys.length ? keys.flatMap((k) => encodeDtc(DTCS[k].spn, DTCS[k].fmi, 1)) : [0, 0, 0, 0];
      const payload = [lamp, 0xff, ...dtcBytes];
      if (payload.length <= 8) {
        const data = new Uint8Array(8).fill(0xff);
        payload.forEach((b, i) => (data[i] = b));
        frames.push({ t, subnet: 'PT', id: buildId(m.priority, m.pgn, sa), data, msgKey: 'DM1', label: `DM1 (${keys.length} DTC)` });
      } else {
        const packets = Math.ceil(payload.length / 7);
        const cm = new Uint8Array([0x20, payload.length & 0xff, payload.length >> 8, packets, 0xff, m.pgn & 0xff, (m.pgn >> 8) & 0xff, (m.pgn >> 16) & 0xff]);
        frames.push({ t, subnet: 'PT', id: buildId(7, 0xec00, sa, 0xff), data: cm, msgKey: null, label: `TP.CM BAM → DM1 (${payload.length} bytes, ${packets} packets)` });
        for (let p = 0; p < packets; p++) {
          const dt = new Uint8Array(8).fill(0xff);
          dt[0] = p + 1;
          for (let i = 0; i < 7; i++) if (payload[p * 7 + i] !== undefined) dt[i + 1] = payload[p * 7 + i];
          frames.push({ t: t + 50 * (p + 1), subnet: 'PT', id: buildId(7, 0xeb00, sa, 0xff), data: dt, msgKey: null, label: `TP.DT #${p + 1} (DM1 payload)` });
        }
      }
    }
    return frames;
  }
}
