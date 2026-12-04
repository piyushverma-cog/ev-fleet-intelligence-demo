import { Cpu } from 'lucide-react';
import type { FleetRow } from '@/store/useFleet';
import { DTCS, dtcCode } from '@/sim/dtc';
import { Badge } from './Badges';

/** Per-ECU health derived from DM1 status and message freshness. */
export function EcuHealth({ row }: { row: FleetRow }) {
  const tel = row.tel;
  const offline = row.freshness === 'OFFLINE';
  const charging = tel?.chargeState === 'CHARGING' || tel?.chargeState === 'COMPLETE' || tel?.chargeState === 'FAULT';
  const ecus: { key: string; name: string; ecu: string }[] = [
    { key: 'BMS', name: 'Battery Management System', ecu: 'BMS' },
    { key: 'VCU', name: 'Vehicle Control Unit', ecu: 'VCU' },
    { key: 'MCU', name: 'Motor Controller / Inverter', ecu: 'MCU' },
    row.model.chargeInterface.startsWith('DC') ? { key: 'CHG', name: 'DC Charger link', ecu: 'Charger' } : { key: 'OBC', name: 'On-board Charger', ecu: 'OBC' },
  ];
  return (
    <div>
      {ecus.map((e) => {
        const active = (tel?.activeDtcs ?? []).map((k) => DTCS[k]).filter((d) => d && d.ecu === e.ecu);
        let badge = <Badge tone="green" dot>OK</Badge>;
        let detail = 'No active DTC · messages within cycle time';
        if (offline) { badge = <Badge tone="slate" dot>No data</Badge>; detail = 'Telematics device offline – ECU status unknown'; }
        else if (active.length) { badge = <Badge tone="orange" dot>{active.length} active DTC</Badge>; detail = active.map((d) => `${dtcCode(d)} – ${d.description ?? 'Pending OEM description'}`).join(' · '); }
        else if ((e.ecu === 'Charger' || e.ecu === 'OBC') && !charging) { badge = <Badge tone="slate">Idle</Badge>; detail = 'Charging link inactive (no charger connected)'; }
        else if (e.ecu === 'MCU' && tel?.vcuState === 'OFF') { badge = <Badge tone="slate">Sleep</Badge>; detail = 'Key-off – motor controller not transmitting'; }
        return (
          <div key={e.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: '1px solid var(--ev-border)' }}>
            <Cpu size={16} color="var(--ev-text-faint)" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{e.key} <span className="faint" style={{ fontWeight: 400 }}>· {e.name}</span></div>
              <div className="faint" style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={detail}>{detail}</div>
            </div>
            {badge}
          </div>
        );
      })}
    </div>
  );
}
