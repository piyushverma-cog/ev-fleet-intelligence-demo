import type { ChargingSession, DtcRecord, Trip } from '@/domain/types';
import { FENCE_BY_ID, VEHICLE_BY_ID } from '@/sim/catalog';
import { dtcCode, dtcDescription } from '@/sim/dtc';
import { fmtNum } from '@/utils/format';
import { formatDateTime, formatDuration, formatTime } from '@/utils/time';
import { Badge, SeverityBadge, SourceTag } from './Badges';
import { Pager } from './Pager';
import { usePaged } from './usePaged';
import { Play } from 'lucide-react';

const fence = (id: string | null) => (id ? FENCE_BY_ID[id]?.name ?? id : '—');

export function TripTable({ trips, onReplay, showVehicle = true, size = 12, selected }: { trips: Trip[]; onReplay?: (t: Trip) => void; showVehicle?: boolean; size?: number; selected?: string }) {
  const p = usePaged(trips, size);
  return (
    <>
      <div className="ev-table-wrap">
        <table className="ev-table">
          <thead>
            <tr>
              {showVehicle && <th>Vehicle</th>}<th>Start</th><th>Duration</th><th>From → To</th>
              <th className="r">Distance <SourceTag source="CAN" /></th><th className="r">Energy</th><th className="r">kWh/km <SourceTag source="CALC" /></th><th className="r">SOC</th><th className="r">Max speed</th>{onReplay && <th />}
            </tr>
          </thead>
          <tbody>
            {p.slice.map((t) => (
              <tr key={t.id} className={selected === t.id ? 'sel' : undefined}>
                {showVehicle && <td><b>{t.vehicleId}</b><span className="sub">{VEHICLE_BY_ID[t.vehicleId].name}</span></td>}
                <td className="nowrap">{formatDateTime(t.start)}</td>
                <td className="nowrap">{formatDuration(t.end - t.start)}</td>
                <td style={{ fontSize: 12.5 }}>{fence(t.startFence)} → {fence(t.endFence)}</td>
                <td className="r num">{fmtNum(t.distanceKm, 2)} km</td>
                <td className="r num" title={t.energyBasis}>{t.energyKwh === null ? <span className="faint" title={`Energy coverage ${fmtNum(t.coveragePct, 0)}% – suppressed`}>N/A</span> : <>{fmtNum(t.energyKwh, 2)} kWh</>}</td>
                <td className="r num">{t.energyKwh !== null && t.distanceKm > 0.2 ? fmtNum(t.energyKwh / t.distanceKm, 2) : '—'}</td>
                <td className="r num nowrap">{t.socStart !== null ? `${fmtNum(t.socStart, 0)} → ${fmtNum(t.socEnd, 0)}%` : '—'}</td>
                <td className="r num">{fmtNum(t.maxSpeed, 0)} km/h</td>
                {onReplay && <td className="r"><button className="ev-btn ev-btn--sm" onClick={() => onReplay(t)}><Play size={12} /> Replay</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...p} />
    </>
  );
}

export function SessionTable({ sessions, showVehicle = true, size = 12, now }: { sessions: ChargingSession[]; showVehicle?: boolean; size?: number; now: number }) {
  const p = usePaged(sessions, size);
  return (
    <>
      <div className="ev-table-wrap">
        <table className="ev-table">
          <thead>
            <tr>
              {showVehicle && <th>Vehicle</th>}<th>Start</th><th>End</th><th>Duration</th><th className="r">SOC before → after</th><th className="r">Energy added</th><th className="r">Peak / avg kW</th><th>Status</th><th>Location</th>
            </tr>
          </thead>
          <tbody>
            {p.slice.map((s) => (
              <tr key={s.id}>
                {showVehicle && <td><b>{s.vehicleId}</b><span className="sub">{s.interface}</span></td>}
                <td className="nowrap">{formatDateTime(s.start)}</td>
                <td className="nowrap">{s.end ? formatTime(s.end) : <span className="faint">in progress</span>}</td>
                <td className="nowrap">{formatDuration((s.end ?? now) - s.start)}</td>
                <td className="r num nowrap">{fmtNum(s.socStart, 0)}% → {s.socEnd === null ? '…' : `${fmtNum(s.socEnd, 0)}%`}</td>
                <td className="r num nowrap" title={s.energyBasis}>{s.energyAddedKwh === null ? 'N/A' : `${fmtNum(s.energyAddedKwh, 1)} kWh`} <SourceTag source={s.energyBasis.includes('counter') ? 'CAN' : 'CALC'} /></td>
                <td className="r num nowrap">{fmtNum(s.peakKw, 0)} / {fmtNum(s.avgKw, 0)}</td>
                <td>{s.status === 'COMPLETE' ? <Badge tone="green">Complete</Badge> : s.status === 'IN_PROGRESS' ? <Badge tone="blue" dot>Charging</Badge> : <Badge tone="red" title={s.faultKey}>Interrupted</Badge>}</td>
                <td style={{ fontSize: 12.5 }}>{fence(s.bay)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...p} />
    </>
  );
}

export function DtcTable({ dtcs, onSelect, showVehicle = true, selected }: { dtcs: DtcRecord[]; onSelect?: (d: DtcRecord) => void; showVehicle?: boolean; selected?: string }) {
  const p = usePaged(dtcs, 12);
  return (
    <>
      <div className="ev-table-wrap">
        <table className="ev-table">
          <thead>
            <tr>{showVehicle && <th>Vehicle</th>}<th>Status</th><th>Source ECU</th><th>Code</th><th>OEM description</th><th>Severity</th><th>First seen</th><th>Last seen</th><th className="r">Count</th></tr>
          </thead>
          <tbody>
            {p.slice.map((d) => (
              <tr key={d.id} className={`${onSelect ? 'click' : ''} ${selected === d.id ? 'sel' : ''}`} onClick={() => onSelect?.(d)}>
                {showVehicle && <td><b>{d.vehicleId}</b><span className="sub">{VEHICLE_BY_ID[d.vehicleId].name}</span></td>}
                <td>{d.active ? <Badge tone="red" dot>Active</Badge> : <Badge tone="slate">Inactive</Badge>}</td>
                <td><b>{d.def.ecu}</b></td>
                <td className="mono nowrap">{dtcCode(d.def)}</td>
                <td style={{ maxWidth: 320 }}>{d.def.description ?? <span className="faint" style={{ fontStyle: 'italic' }}>{dtcDescription(d.def)}</span>}</td>
                <td><SeverityBadge s={d.def.severity} /></td>
                <td className="nowrap">{formatDateTime(d.firstSeen)}</td>
                <td className="nowrap">{formatDateTime(d.lastSeen)}</td>
                <td className="r num">{d.occurrences}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...p} />
    </>
  );
}
