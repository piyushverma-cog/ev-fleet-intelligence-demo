import type { Telemetry, VehicleModel } from './types';
import { canMetric, naMetric, NA_REASON_VEHICLE, type Metric } from './calc';
import { fmtNum } from '@/utils/format';

/** Live metric tiles for a vehicle, tagged by source. Unexposed signals stay N/A. */
export function liveMetrics(tel: Telemetry | null, model: VehicleModel) {
  const t = tel;
  const power: Metric = t?.powerKw === null || t?.powerKw === undefined
    ? naMetric('Battery power', 'Needs pack voltage and current signals', 'kW')
    : {
        label: 'Battery power', value: t.powerKw, unit: 'kW', source: 'CALC', formula: 'P = V × I ÷ 1000 (sign: + discharge / − charge)',
        inputs: [
          { label: 'Pack voltage (BMS)', value: `${fmtNum(t.packV, 1)} V`, source: 'CAN' },
          { label: 'Pack current (BMS)', value: `${fmtNum(t.packI, 1)} A`, source: 'CAN' },
        ],
        note: 'Sign convention confirmed against sample CAN log (demo). To be validated against OEM definition.',
      };
  const tempSpread: Metric = t?.battTmax != null && t?.battTmin != null
    ? { label: 'Pack temp spread', value: t.battTmax - t.battTmin, unit: '°C', digits: 0, source: 'CALC', formula: 'Max sensor temperature − min sensor temperature', inputs: [{ label: 'Max (BMS)', value: `${t.battTmax} °C`, source: 'CAN' }, { label: 'Min (BMS)', value: `${t.battTmin} °C`, source: 'CAN' }, { label: 'Sensors reporting', value: `${model.battSensors}`, source: 'CAN' }] }
    : naMetric('Pack temp spread', 'Needs min & max temperature signals', '°C');
  return {
    battery: [
      canMetric('State of charge', t?.soc, '%', 1),
      t?.soh != null ? { ...canMetric('State of health', t.soh, '%', 1), note: 'OEM-reported by BMS' } : naMetric('State of health', 'Not exposed by BMS – not inferred from demo data', '%'),
      canMetric('Pack voltage', t?.packV, 'V', 1),
      canMetric('Pack current', t?.packI, 'A', 1),
      power,
      canMetric('Pack temp max', t?.battTmax, '°C', 0),
      canMetric('Pack temp min', t?.battTmin, '°C', 0),
      t?.battTavg != null ? canMetric('Pack temp avg', t.battTavg, '°C', 0) : naMetric('Pack temp avg', NA_REASON_VEHICLE, '°C'),
      tempSpread,
      t?.energyRemaining != null ? canMetric('Remaining energy', t.energyRemaining, 'kWh', 1) : naMetric('Remaining energy', 'BMS remaining-energy signal not exposed', 'kWh'),
    ],
    vehicle: [
      canMetric('Vehicle speed', t?.speed, 'km/h', 1),
      { label: 'GPS speed', value: t?.gpsSpeed ?? null, unit: 'km/h', source: 'GPS' as const, digits: 1 },
      canMetric('Odometer', t?.odometer, 'km', 1),
      canMetric('Motor speed', t?.motorRpm, 'rpm', 0),
      t?.motorTorque != null ? canMetric('Motor torque', t.motorTorque, 'Nm', 0) : naMetric('Motor torque', 'Torque not exposed on this model', 'Nm'),
      canMetric('Motor temp', t?.motorTemp, '°C', 0),
      canMetric('Inverter temp', t?.inverterTemp, '°C', 0),
    ],
  };
}
