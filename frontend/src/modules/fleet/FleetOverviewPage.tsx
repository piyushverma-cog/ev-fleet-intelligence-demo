import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, AlertTriangle, BatteryCharging, BatteryLow, Leaf, PlugZap, Route, Search, SignalHigh, Square, Truck, WifiOff, Zap } from 'lucide-react';
import type { FleetStatus } from '@/domain/types';
import { useFleet, type FleetRow } from '@/store/useFleet';
import { KpiCard } from '@/components/common/KpiCard';
import { Panel, Seg } from '@/components/common/Panel';
import { FreshnessBadge, SeverityBadge, SourceTag, StatusBadge, EstimateTag } from '@/components/common/Badges';
import { SocBar } from '@/components/common/SocBar';
import { MetricInline } from '@/components/common/MetricTile';
import { FleetMap } from '@/components/map/FleetMap';
import { STATUS_META, CHART } from '@/components/common/status';
import { ChartTip } from '@/components/common/ChartTip';
import { dailyFor, dayKeys, fleetTotals } from '@/domain/calc';
import { fmtNum, mean } from '@/utils/format';
import { timeAgo } from '@/utils/time';
import { useUi } from '@/store/uiStore';
import { MODELS, VEHICLE_BY_ID } from '@/sim/catalog';
import type { MapMarker } from '@/components/map/types';

type Period = '1' | '7' | '14';
const SOC_BANDS = [
  { id: 'lt20', label: '< 20%', test: (s: number) => s < 20, color: CHART.red },
  { id: '20-40', label: '20–40%', test: (s: number) => s >= 20 && s < 40, color: CHART.orange },
  { id: '40-70', label: '40–70%', test: (s: number) => s >= 40 && s < 70, color: CHART.blue },
  { id: 'gte70', label: '≥ 70%', test: (s: number) => s >= 70, color: CHART.green },
];

export function markerFor(r: FleetRow, selected?: string): MapMarker | null {
  if (!r.tel) return null;
  return { id: r.vehicle.id, pos: { lat: r.tel.lat, lng: r.tel.lng }, color: STATUS_META[r.status].color, label: r.vehicle.id.slice(3), heading: r.tel.heading, ring: selected === r.vehicle.id, dim: r.status === 'OFFLINE' };
}

export function FleetOverviewPage() {
  const { rows, engine, now, th, sites } = useFleet();
  const nav = useNavigate();
  const showMath = useUi((s) => s.showMath);
  const [status, setStatus] = useState<FleetStatus | 'ALL'>('ALL');
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [band, setBand] = useState('all');
  const [period, setPeriod] = useState<Period>('1');
  const [mapSite, setMapSite] = useState(sites[0].id);
  const site = sites.find((s) => s.id === mapSite) ?? sites[0];

  const counts = useMemo(() => {
    const c: Record<string, number> = { RUNNING: 0, STOPPED: 0, CHARGING: 0, FAULT: 0, OFFLINE: 0, UNKNOWN: 0 };
    rows.forEach((r) => c[r.status]++);
    return c;
  }, [rows]);

  const filtered = rows.filter((r) => {
    if (status !== 'ALL' && r.status !== status) return false;
    if (type !== 'all' && r.model.type !== type) return false;
    if (band !== 'all') {
      const s = r.tel?.soc;
      if (s === null || s === undefined || !SOC_BANDS.find((b) => b.id === band)!.test(s)) return false;
    }
    if (q && !`${r.vehicle.id} ${r.vehicle.name} ${r.model.name} ${r.vehicle.regNo}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  // --- brief §7 KPIs
  const socRows = rows.filter((r) => r.freshness !== 'OFFLINE' && r.tel?.soc !== null && r.tel?.soc !== undefined);
  const socAvg = mean(socRows.map((r) => r.tel!.soc!));
  const below = socRows.filter((r) => r.tel!.soc! < th.lowSoc).length;
  const days = dayKeys(now, Number(period));
  const totals = useMemo(() => fleetTotals(dailyFor(engine, rows.map((r) => r.vehicle.id), days), period === '1' ? 'Today (IST, so far)' : `Last ${period} days`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engine.version, period, rows.length]);
  const faulting = rows.filter((r) => (r.tel?.activeDtcs.length ?? 0) > 0).length;

  const bandData = SOC_BANDS.map((b) => ({ band: b.label, vehicles: socRows.filter((r) => b.test(r.tel!.soc!)).length, color: b.color, id: b.id }));
  const ids = new Set(rows.map((r) => r.vehicle.id));
  const activeAlerts = engine.alerts.filter((a) => a.state !== 'CLEARED' && ids.has(a.vehicleId)).sort((a, b) => b.raisedAt - a.raisedAt).slice(0, 7);
  const markers = rows.filter((r) => r.site.id === site.id).map((r) => markerFor(r)).filter((m): m is MapMarker => !!m);

  const statusCards: { s: FleetStatus | 'ALL'; label: string; icon: typeof Truck; tone: 'primary' | 'green' | 'slate' | 'blue' | 'orange' | 'red'; value: number }[] = [
    { s: 'ALL', label: 'Total vehicles', icon: Truck, tone: 'primary', value: rows.length },
    { s: 'RUNNING', label: 'Running', icon: Activity, tone: 'green', value: counts.RUNNING },
    { s: 'STOPPED', label: 'Stopped / ready', icon: Square, tone: 'slate', value: counts.STOPPED },
    { s: 'CHARGING', label: 'Charging', icon: PlugZap, tone: 'blue', value: counts.CHARGING },
    { s: 'FAULT', label: 'Fault / warning', icon: AlertTriangle, tone: 'orange', value: counts.FAULT },
    { s: 'OFFLINE', label: 'Offline', icon: WifiOff, tone: 'red', value: counts.OFFLINE },
  ];

  return (
    <div>
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
        {statusCards.map((c) => (
          <KpiCard key={c.s} icon={c.icon} tone={c.tone} label={c.label} value={c.value} selected={status === c.s} onClick={() => setStatus(status === c.s ? 'ALL' : c.s)}
            sub={c.s === 'ALL' ? `${sites.length} site${sites.length > 1 ? 's' : ''} · ${MODELS.length} models` : `${rows.length ? Math.round((c.value / rows.length) * 100) : 0}% of fleet`} />
        ))}
      </div>

      <div className="ev-toolbar" style={{ marginBottom: 12 }}>
        <span className="muted" style={{ fontSize: 12.5, fontWeight: 500 }}>Fleet KPIs</span>
        <Seg value={period} onChange={setPeriod} options={[{ id: '1', label: 'Today' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} />
        <span className="spacer" />
        <span className="faint" style={{ fontSize: 11.5 }}>Click any <SourceTag source="CALC" /> value to see how it is calculated</span>
      </div>
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
        <KpiCard icon={BatteryCharging} tone="green" label="Fleet SOC average" value={isNaN(socAvg) ? '—' : fmtNum(socAvg, 1)} unit="%" sub={`${socRows.length} of ${rows.length} vehicles with valid, recent SOC`} tag={<SourceTag source="CALC" metric={{ label: 'Fleet SOC average', value: socAvg, unit: '%', source: 'CALC', formula: 'Mean of SOC across vehicles with a valid SOC reading that is not offline', inputs: socRows.map((r) => ({ label: r.vehicle.id, value: `${fmtNum(r.tel!.soc!, 1)} %`, source: 'CAN' as const })), note: 'Offline vehicles are excluded – their last SOC is not current.' }} />} />
        <KpiCard icon={BatteryLow} tone={below ? 'red' : 'slate'} label={`Below ${th.lowSoc}% SOC`} value={below} sub="Configured threshold (Settings)" onClick={() => setBand(band === 'lt20' ? 'all' : 'lt20')} selected={band === 'lt20'} />
        <KpiCard icon={Route} tone="blue" label="Total distance" value={fmtNum(totals.distanceKm, 0)} unit="km" sub="Σ CAN odometer deltas" tag={<SourceTag source="CALC" metric={{ label: 'Total distance', value: totals.distanceKm, unit: 'km', digits: 0, source: 'CALC', formula: 'Σ (odometer[t] − odometer[t−1]) for each vehicle over valid consecutive samples', basis: 'VCU high-resolution odometer (J1939 SPN 917)', window: period === '1' ? 'Today (IST)' : `Last ${period} days` }} />} />
        <KpiCard icon={Zap} tone="purple" label="Energy consumed" value={fmtNum(totals.energyKwh, 0)} unit="kWh" sub={`Regen recovered ${fmtNum(totals.regenKwh, 0)} kWh`} tag={<SourceTag source="CALC" metric={{ label: 'Total energy consumed', value: totals.energyKwh, unit: 'kWh', digits: 0, source: 'CALC', formula: 'Σ Δ BMS cumulative discharge counter (where exposed) + Σ ∫ V×I dt (vehicles without counters)', note: 'Vehicles with counters keep full accuracy across data gaps; integrated estimates lose gap intervals.', coverage: totals.expected ? (totals.received / totals.expected) * 100 : 0 }} />} />
        <KpiCard icon={Leaf} tone="teal" label="Fleet mileage" value={totals.efficiency.value === null ? 'N/A' : fmtNum(totals.efficiency.value, 2)} unit={totals.efficiency.value === null ? undefined : 'km/kWh'} sub={`${totals.eligibleVehicles} eligible vehicles · Σkm ÷ ΣkWh`} onClick={() => nav('/app/mileage')} tag={<SourceTag source="CALC" metric={totals.efficiency} />} />
        <KpiCard icon={SignalHigh} tone={totals.availabilityPct > 97 ? 'green' : 'orange'} label="Data availability" value={fmtNum(totals.availabilityPct, 1)} unit="%" sub={`Faulting vehicles: ${faulting}`} tag={<SourceTag source="CALC" metric={{ label: 'Data availability', value: totals.availabilityPct, unit: '%', source: 'CALC', formula: 'Received 1-min reporting intervals ÷ expected intervals', inputs: [{ label: 'Received intervals', value: totals.received.toLocaleString('en-IN'), source: 'CALC' }, { label: 'Expected intervals', value: totals.expected.toLocaleString('en-IN'), source: 'CALC' }] }} />} />
      </div>

      <div className="ev-grid ev-grid-main ev-section">
        <Panel title="Live fleet map" sub="Current GPS position, movement status and geofences" flush
          actions={sites.length > 1 ? <Seg value={site.id} onChange={setMapSite} options={sites.map((s) => ({ id: s.id, label: s.short }))} /> : <span className="faint" style={{ fontSize: 12 }}>{site.location}</span>}>
          <div style={{ height: 440 }}>
            <FleetMap site={site} markers={markers} onMarkerClick={(id) => nav(`/app/vehicles/${id}`)} />
          </div>
        </Panel>
        <div className="ev-stack">
          <Panel title="SOC distribution" sub={`${socRows.length} vehicles with valid SOC · click a bar to filter`}>
            <div style={{ height: 150 }}>
              <ResponsiveContainer>
                <BarChart data={bandData} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="band" tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTip digits={0} unit="vehicles" />} cursor={{ fill: 'rgba(91,92,246,0.06)' }} />
                  <Bar dataKey="vehicles" name="Vehicles" radius={[5, 5, 0, 0]} onClick={(d: { id?: string }) => d.id && setBand(band === d.id ? 'all' : d.id)} style={{ cursor: 'pointer' }}>
                    {bandData.map((b) => <Cell key={b.id} fill={b.color} fillOpacity={band === 'all' || band === b.id ? 1 : 0.3} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel title="Active alerts" sub="Active and acknowledged, newest first" actions={<button className="ev-btn ev-btn--sm" onClick={() => nav('/app/diagnostics')}>View all</button>} flush>
            {activeAlerts.length === 0 ? <div className="ev-empty">No open alerts</div> : (
              <div style={{ maxHeight: 214, overflowY: 'auto' }}>
                {activeAlerts.map((a) => (
                  <div key={a.id} onClick={() => nav(`/app/diagnostics?alert=${a.id}`)} style={{ display: 'flex', gap: 10, padding: '9px 16px', borderBottom: '1px solid var(--ev-border)', cursor: 'pointer', alignItems: 'center' }}>
                    <AlertTriangle size={15} color={a.state === 'ACTIVE' ? 'var(--ev-red)' : 'var(--ev-orange)'} style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.vehicleId} · {a.title}</div>
                      <div className="faint" style={{ fontSize: 11.5 }}>{VEHICLE_BY_ID[a.vehicleId].name} · {timeAgo(a.raisedAt, now)}</div>
                    </div>
                    <SeverityBadge s={a.severity} />
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Panel flush title="Fleet status" sub={`${filtered.length} of ${rows.length} vehicles · status freshness from last valid device message`}
        actions={
          <>
            <span className="ev-input-search"><Search size={14} /><input className="ev-input" placeholder="Search vehicle, model, reg…" value={q} onChange={(e) => setQ(e.target.value)} /></span>
            <select className="ev-select" value={type} onChange={(e) => setType(e.target.value)}><option value="all">All equipment</option><option value="Dumper">Dumpers</option><option value="Loader">Loaders</option><option value="Shuttle">Shuttles</option></select>
            <select className="ev-select" value={status} onChange={(e) => setStatus(e.target.value as FleetStatus | 'ALL')}><option value="ALL">All statuses</option>{(Object.keys(STATUS_META) as FleetStatus[]).map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</select>
            <select className="ev-select" value={band} onChange={(e) => setBand(e.target.value)}><option value="all">All SOC</option>{SOC_BANDS.map((b) => <option key={b.id} value={b.id}>SOC {b.label}</option>)}</select>
          </>
        }>
        <div className="ev-table-wrap">
          <table className="ev-table">
            <thead>
              <tr>
                <th>Vehicle</th><th>Equipment model</th><th>Site</th><th>Status</th><th>Data</th><th>SOC <SourceTag source="CAN" /></th>
                <th className="r">Est. range</th><th className="r">Odometer</th><th className="r">Speed</th><th>Last update</th><th className="c">Alerts</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.vehicle.id} className="click" onClick={() => nav(`/app/vehicles/${r.vehicle.id}`)}>
                  <td><b>{r.vehicle.id}</b><span className="sub">{r.vehicle.name} · {r.vehicle.regNo}</span></td>
                  <td>{r.model.id}<span className="sub">{r.model.type} · {r.model.chemistry} {r.model.nominalKwh} kWh</span></td>
                  <td>{r.site.short}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td><FreshnessBadge f={r.freshness} /></td>
                  <td><SocBar soc={r.tel?.soc ?? null} low={th.lowSoc} /></td>
                  <td className="r">{r.range.value !== null ? <span className="nowrap"><MetricInline m={r.range} /></span> : <span className="faint" style={{ fontSize: 12, fontStyle: 'italic' }} title={r.range.unavailableReason}>N/A</span>}</td>
                  <td className="r num">{r.tel?.odometer !== null && r.tel?.odometer !== undefined ? `${fmtNum(r.tel.odometer, 1)} km` : '—'}</td>
                  <td className="r num">{r.status === 'OFFLINE' ? <span className="faint">—</span> : `${fmtNum(r.tel?.speed ?? 0, 0)} km/h`}</td>
                  <td className="nowrap">{r.lastSeen ? timeAgo(r.lastSeen, now) : 'never'}</td>
                  <td className="c">{r.activeAlerts ? <span className="ev-badge tone-red">{r.activeAlerts}</span> : <span className="faint">0</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ev-pager" style={{ justifyContent: 'flex-start', gap: 14 }}>
          <span><EstimateTag /> Range is a Cognecto estimate (remaining energy ÷ recent kWh/km). Shuttles show N/A: no remaining-energy signal or OEM usable capacity.</span>
        </div>
      </Panel>
    </div>
  );
}

