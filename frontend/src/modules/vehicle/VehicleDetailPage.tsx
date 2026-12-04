import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Cpu, MapPin, RadioTower, Route as RouteIcon } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { Panel, Tabs, Seg } from '@/components/common/Panel';
import { FreshnessBadge, StatusBadge, SourceTag, Badge } from '@/components/common/Badges';
import { SocGauge } from '@/components/common/SocBar';
import { MetricTile } from '@/components/common/MetricTile';
import { TimeSeries, withGaps, type Series } from '@/components/common/TimeSeries';
import { EcuHealth } from '@/components/common/EcuHealth';
import { DtcTable, SessionTable, TripTable } from '@/components/common/tables';
import { FleetMap } from '@/components/map/FleetMap';
import { markerFor } from '@/modules/fleet/FleetOverviewPage';
import { liveMetrics } from '@/domain/vehicleMetrics';
import { efficiencyMetric, visibleRing, windowEnergy, timeToTarget } from '@/domain/calc';
import { CHART } from '@/components/common/status';
import { fmtNum } from '@/utils/format';
import { HOUR, formatDateTime, istMidnight, timeAgo } from '@/utils/time';
import { MESSAGES } from '@/sim/dbc';
import { chargeTarget } from '@/sim/physics';
import type { Telemetry } from '@/domain/types';

type Tab = 'overview' | 'battery' | 'powertrain' | 'charging' | 'trips' | 'faults';

const blank = (t: number) => ({ t } as unknown as Telemetry);

export function VehicleDetailPage() {
  const { vehicleId } = useParams();
  const nav = useNavigate();
  const { rows, engine, now, th } = useFleet();
  const [tab, setTab] = useState<Tab>('overview');
  const [hrs, setHrs] = useState<'6' | '24' | '48'>('24');
  const row = rows.find((r) => r.vehicle.id === vehicleId);
  if (!rows.length) return null;
  if (!row) return <Navigate to={`/app/vehicles/${rows[0].vehicle.id}`} replace />;
  const { vehicle: v, model: m, tel, rt } = row;
  const metrics = liveMetrics(tel, m);
  const ring = visibleRing(rt);
  const from = now - Number(hrs) * HOUR;
  const detail = withGaps(rt.detail.filter((x) => x.t >= from), 3 * 60_000, blank);
  const today = windowEnergy(rt.detail, istMidnight(now), now);
  const eff = efficiencyMetric(today.distanceKm, today.energyKwh, today.basis, 'Today (IST)', today.totalMin ? (today.validMin / today.totalMin) * 100 : 0);
  const exposed = MESSAGES.filter((x) => m.messages.includes(x.key)).flatMap((x) => x.signals).filter((s) => s.key);
  const sessions = engine.allSessions().filter((s) => s.vehicleId === v.id).sort((a, b) => b.start - a.start);
  const trips = engine.trips.filter((t) => t.vehicleId === v.id).slice(-300).reverse();
  const dtcs = engine.dtcs.filter((d) => d.vehicleId === v.id).sort((a, b) => b.lastSeen - a.lastSeen);
  const ttt = timeToTarget(rt, chargeTarget(m));
  const marker = markerFor(row, v.id);

  const hist = (series: Series[], extra?: Partial<Parameters<typeof TimeSeries>[0]>) => <TimeSeries data={detail as unknown as Record<string, number | null>[]} series={series} multiDay={hrs === '48'} {...extra} />;

  return (
    <div>
      {/* identity bar */}
      <div className="ev-card" style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', marginBottom: 16 }}>
        <select className="ev-select" value={v.id} onChange={(e) => nav(`/app/vehicles/${e.target.value}`)} style={{ fontWeight: 600, minWidth: 210 }}>
          {rows.map((r) => <option key={r.vehicle.id} value={r.vehicle.id}>{r.vehicle.id} · {r.vehicle.name}</option>)}
        </select>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><StatusBadge status={row.status} /><FreshnessBadge f={row.freshness} /></div>
        <dl className="ev-kv" style={{ gridTemplateColumns: 'auto auto auto auto auto auto auto auto', gap: '2px 10px', fontSize: 12.5, margin: 0 }}>
          <dt>Model</dt><dd>{m.name}</dd><dt>Site</dt><dd>{row.site.short}</dd><dt>Reg.</dt><dd>{v.regNo}</dd><dt>Device</dt><dd className="mono">{v.deviceId}</dd>
          <dt>Battery</dt><dd>{m.chemistry} · {m.nominalKwh} kWh nominal</dd><dt>Charging</dt><dd>{m.chargeInterface}</dd><dt>Firmware</dt><dd>{v.firmware}</dd><dt>Last update</dt><dd>{row.lastSeen ? `${formatDateTime(row.lastSeen)} (${timeAgo(row.lastSeen, now)})` : 'never'}</dd>
        </dl>
        <span style={{ flex: 1 }} />
        <Badge tone="primary" title="Signals in this model's CAN signal map">{exposed.length} mapped signals</Badge>
        <button className="ev-btn" onClick={() => nav(`/app/console/${v.id}`)}><RadioTower size={15} /> CAN console</button>
        <button className="ev-btn" onClick={() => nav(`/app/trips?vehicle=${v.id}`)}><RouteIcon size={15} /> Trips</button>
      </div>
      {row.freshness === 'OFFLINE' && (
        <div className="ev-callout tone-red" style={{ marginBottom: 16, color: 'var(--ev-text)' }}>
          <MapPin size={15} color="var(--ev-red)" /> Telematics device offline since {formatDateTime(row.lastSeen)}. Values below are the <b>last known</b> readings, not live. Vehicle ECU status is unknown.
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'battery', label: 'Battery & energy' }, { id: 'powertrain', label: 'Motor & powertrain' },
        { id: 'charging', label: 'Charging', count: sessions.length }, { id: 'trips', label: 'Trips', count: trips.length }, { id: 'faults', label: 'Faults', count: dtcs.filter((d) => d.active).length },
      ]} />

      {tab === 'overview' && (
        <div className="ev-stack">
          <div className="ev-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr)' }}>
            <Panel title="Battery" sub="BMS signals">
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><SocGauge soc={tel?.soc ?? null} size={170} low={th.lowSoc} /></div>
              <div className="ev-metric-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <MetricTile m={metrics.battery[1]} />
                <MetricTile m={row.range} />
                <MetricTile m={metrics.battery[2]} />
                <MetricTile m={metrics.battery[3]} />
              </div>
            </Panel>
            <div className="ev-stack">
              <Panel title="Live signals" sub={`1 Hz decoded values · ${tel ? `VCU state ${tel.vcuState ?? 'N/A'} · drive mode ${tel.driveMode ?? '—'}` : 'no data'}`} actions={<span style={{ display: 'inline-flex', gap: 6 }}><SourceTag source="CAN" /><SourceTag source="GPS" /><SourceTag source="CALC" /><SourceTag source="NA" /></span>}>
                <div className="ev-metric-grid">
                  {[metrics.battery[4], metrics.battery[5], metrics.battery[6], metrics.battery[8], ...metrics.vehicle, eff].map((x) => <MetricTile key={x.label} m={x} />)}
                </div>
              </Panel>
            </div>
          </div>
          <div className="ev-grid ev-grid-3">
            <Panel title="Last 5 minutes" sub="Speed and battery power at 1 Hz" style={{ gridColumn: 'span 2' }}>
              {ring.length > 3 ? (
                <TimeSeries seconds height={210} data={ring as unknown as Record<string, number | null>[]} series={[
                  { key: 'speed', name: 'Speed', color: CHART.green, unit: 'km/h' },
                  { key: 'powerKw', name: 'Battery power', color: CHART.purple, unit: 'kW', axis: 'right', type: 'area' },
                ]} />
              ) : <div className="ev-empty">No live samples (device {row.freshness.toLowerCase()})</div>}
            </Panel>
            <Panel title="ECU health" sub="DM1 status + message timeouts" flush icon={<Cpu size={15} />}>
              <EcuHealth row={row} />
              {tel?.chargeState === 'CHARGING' && <div style={{ padding: 12 }}><MetricTile m={ttt} /></div>}
            </Panel>
          </div>
          <Panel title="Location" sub={tel ? `${tel.lat.toFixed(5)}, ${tel.lng.toFixed(5)} · ${tel.fence ? `inside ${row.site.geofences.find((f) => f.id === tel.fence)?.name}` : 'on haul road'}` : ''} flush>
            <div style={{ height: 320 }}>{marker && <FleetMap site={row.site} markers={[marker]} />}</div>
          </Panel>
        </div>
      )}

      {tab === 'battery' && (
        <div className="ev-stack">
          <div className="ev-metric-grid">{metrics.battery.map((x) => <MetricTile key={x.label} m={x} />)}</div>
          <div className="ev-toolbar" style={{ marginBottom: 0 }}><span className="muted" style={{ fontSize: 12.5 }}>History window</span><Seg value={hrs} onChange={setHrs} options={[{ id: '6', label: '6 h' }, { id: '24', label: '24 h' }, { id: '48', label: '48 h' }]} /><span className="faint" style={{ fontSize: 12 }}>Gaps in lines are missing data – never interpolated.</span></div>
          <div className="ev-grid ev-grid-2">
            <Panel title="State of charge" sub="BMS SOC (CAN)">{hist([{ key: 'soc', name: 'SOC', color: CHART.green, unit: '%', type: 'area' }], { yDomain: [0, 100], refLines: [{ y: th.lowSoc, label: `Low SOC ${th.lowSoc}%` }] })}</Panel>
            <Panel title="Pack voltage & current" sub="+ discharge / − charge">{hist([{ key: 'packV', name: 'Voltage', color: CHART.blue, unit: 'V' }, { key: 'packI', name: 'Current', color: CHART.orange, unit: 'A', axis: 'right' }])}</Panel>
            <Panel title="Battery power" sub="Calculated V × I">{hist([{ key: 'powerKw', name: 'Power', color: CHART.purple, unit: 'kW', type: 'area' }])}</Panel>
            <Panel title="Pack temperatures" sub={`Min / avg / max of ${m.battSensors} sensors`}>{hist([{ key: 'battTmax', name: 'Max', color: CHART.red, unit: '°C' }, ...(m.signals.includes('battTavg') ? [{ key: 'battTavg', name: 'Avg', color: CHART.orange, unit: '°C' }] : []), { key: 'battTmin', name: 'Min', color: CHART.blue, unit: '°C' }], { refLines: [{ y: th.battTempHigh, label: `Demo limit ${th.battTempHigh} °C` }] })}</Panel>
          </div>
        </div>
      )}

      {tab === 'powertrain' && (
        <div className="ev-stack">
          <div className="ev-metric-grid">{metrics.vehicle.map((x) => <MetricTile key={x.label} m={x} />)}</div>
          <div className="ev-toolbar" style={{ marginBottom: 0 }}><span className="muted" style={{ fontSize: 12.5 }}>History window</span><Seg value={hrs} onChange={setHrs} options={[{ id: '6', label: '6 h' }, { id: '24', label: '24 h' }, { id: '48', label: '48 h' }]} /></div>
          <div className="ev-grid ev-grid-2">
            <Panel title="Speed" sub="CAN wheel-based speed (J1939 SPN 84)">{hist([{ key: 'speed', name: 'Speed', color: CHART.green, unit: 'km/h' }])}</Panel>
            <Panel title="Motor speed & torque" sub={m.signals.includes('motorTorque') ? 'Motor controller' : 'Torque not exposed on this model'}>{hist([{ key: 'motorRpm', name: 'RPM', color: CHART.blue, unit: 'rpm' }, ...(m.signals.includes('motorTorque') ? [{ key: 'motorTorque', name: 'Torque', color: CHART.orange, unit: 'Nm', axis: 'right' as const }] : [])], { digits: 0 })}</Panel>
            <Panel title="Motor & inverter temperature" sub="Threshold lines are demo defaults">{hist([{ key: 'motorTemp', name: 'Motor', color: CHART.orange, unit: '°C' }, { key: 'inverterTemp', name: 'Inverter', color: CHART.red, unit: '°C' }], { refLines: [{ y: th.inverterTempHigh, label: `Inverter limit ${th.inverterTempHigh} °C` }], digits: 0 })}</Panel>
            <Panel title="Odometer" sub="VCU high-resolution distance (SPN 917)">{hist([{ key: 'odometer', name: 'Odometer', color: CHART.slate, unit: 'km' }], { digits: 1 })}</Panel>
          </div>
        </div>
      )}

      {tab === 'charging' && <Panel title="Charging sessions" sub={`${m.chargeInterface} · energy added from ${m.signals.includes('cumCharge') ? 'BMS charge counter (CAN)' : 'V × I integration (calculated)'}`} flush><SessionTable sessions={sessions} showVehicle={false} now={now} /></Panel>}
      {tab === 'trips' && <Panel title="Trips" sub="Movement-based: a trip ends at the first stationary sample" flush actions={<button className="ev-btn ev-btn--sm" onClick={() => nav(`/app/trips?vehicle=${v.id}`)}>Open trip replay</button>}><TripTable trips={trips} showVehicle={false} onReplay={(t) => nav(`/app/trips?vehicle=${v.id}&trip=${t.id}`)} /></Panel>}
      {tab === 'faults' && <Panel title="Diagnostic trouble codes" sub="From DM1 broadcasts. Descriptions and severities only where OEM supplied them." flush actions={<button className="ev-btn ev-btn--sm" onClick={() => nav('/app/diagnostics')}>Diagnostics & alerts</button>}><DtcTable dtcs={dtcs} showVehicle={false} /></Panel>}
      <div style={{ marginTop: 10 }} className="faint">
        <span style={{ fontSize: 11.5 }}>Today so far: {fmtNum(today.distanceKm, 1)} km · {fmtNum(today.energyKwh, 1)} kWh · basis: {today.basis}</span>
      </div>
    </div>
  );
}
