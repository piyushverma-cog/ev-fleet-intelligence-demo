/**
 * DEMO diagnostic trouble-code catalogue. Proprietary SPNs sit in the J1939
 * proprietary range (520192–524287). Descriptions/severities are marked as
 * demo OEM mappings; codes without an OEM mapping stay "Unclassified"
 * (brief §4.6 – never infer safety-critical severity).
 */
import type { DtcDef } from '@/domain/types';

export const DTCS: Record<string, DtcDef> = {
  BMS_CELL_T_HIGH: { key: 'BMS_CELL_T_HIGH', ecu: 'BMS', spn: 520400, fmi: 16, description: 'Battery temperature above normal – warning level', severity: 'Warning', lamp: 'AWL' },
  BMS_ISO_LOW: { key: 'BMS_ISO_LOW', ecu: 'BMS', spn: 520410, fmi: 18, description: 'HV insulation resistance below normal – warning level', severity: 'Warning', lamp: 'AWL' },
  BMS_T_SPREAD: { key: 'BMS_T_SPREAD', ecu: 'BMS', spn: 520415, fmi: 14, description: 'Pack temperature imbalance', severity: 'Info', lamp: null },
  MCU_INV_OT: { key: 'MCU_INV_OT', ecu: 'MCU', spn: 520500, fmi: 16, description: 'Inverter heatsink temperature high – power derate', severity: 'Warning', lamp: 'AWL' },
  MCU_RESOLVER: { key: 'MCU_RESOLVER', ecu: 'MCU', spn: 520510, fmi: 2, description: 'Motor position sensor signal erratic', severity: 'Unclassified', lamp: 'AWL' },
  VCU_BMS_TIMEOUT: { key: 'VCU_BMS_TIMEOUT', ecu: 'VCU', spn: 520600, fmi: 9, description: 'BMS message abnormal update rate', severity: 'Info', lamp: null },
  VCU_UNMAPPED: { key: 'VCU_UNMAPPED', ecu: 'VCU', spn: 520612, fmi: 31, description: null, severity: 'Unclassified', lamp: null },
  CHG_OT: { key: 'CHG_OT', ecu: 'Charger', spn: 0x1a00, fmi: 1, description: 'Charger stopped: charger over-temperature (CST)', severity: 'Warning', lamp: null },
  CHG_CONNECTOR: { key: 'CHG_CONNECTOR', ecu: 'Charger', spn: 0x1a00, fmi: 2, description: 'Charger stopped: connector fault (CST)', severity: 'Warning', lamp: null },
  OBC_AC_UV: { key: 'OBC_AC_UV', ecu: 'OBC', spn: 520700, fmi: 1, description: 'OBC AC input under-voltage – charging suspended', severity: 'Info', lamp: null },
};

export const dtcCode = (d: DtcDef) => `SPN ${d.spn} / FMI ${d.fmi}`;
export const dtcDescription = (d: DtcDef) => d.description ?? 'Pending OEM description';
