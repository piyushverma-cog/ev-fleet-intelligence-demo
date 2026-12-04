import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Pause, Play, SkipBack, Route as RouteIcon, Timer, Gauge, Download, Info, MapPin } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { Callout, Panel, Seg, Tabs } from '@/components/common/Panel';
import { KpiCard } from '@/components/common/KpiCard';
import { Badge, SourceTag } from '@/components/common/Badges';
import { TripTable } from '@/components/common/tables';
import { TimeSeries } from '@/components/common/TimeSeries';
import { ChartTip } from '@/components/common/ChartTip';
import { FleetMap } from '@/components/map/FleetMap';
import { CHART, STATUS_META } from '@/components/common/status';
import { usePaged } from '@/components/common/usePaged';
import { Pager } from '@/components/common/Pager';
import { DAY, HOUR, MIN, formatDateTime, formatDuration, formatTime, istHour } from '@/utils/time';
import { fmtNum, sum } from '@/utils/format';
import { haversineM } from '@/utils/geo';
import { FENCE_BY_ID, VEHICLE_BY_ID } from '@/sim/catalog';
import { dailyFor, dayKeys, fleetTotals } from '@/domain/calc';
import { downloadCsv } from '@/utils/csv';
import type { Telemetry, Trip } from '@/domain/types';

type Tab = 'replay' | 'trips' | 'util' | 'fences';

export function TripsPage() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('trip') || params.get('vehicle') ? 'replay' : 'replay');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'replay', label: 'Trip replay' }, { id: 'trips', label: 'Trip log' }, { id: 'util', label: 'Utilisation' }, { id: 'fences', label: 'Sites & geofences' }]} />
      {tab === 'replay' && <Replay params={params} setParams={setParams} />}
      {tab === 'trips' && <TripLog />}
      {tab === 'util' && <Utilisation />}
      {tab === 'fences' && <Geofences />}
    </div>
  );
}

// ---------------------------------------------------------------- replay
function lerp(a: Telemetry, b: Telemetry, f: number) {
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

function Replay({ params, setParams }: { params: URLSearchParams; setParams: (p: Record<string, string>) => void }) {
  const { rows, engine, now } = useFleet();
  const vid = params.get('vehicle') && rows.some((r) => r.vehicle.id === params.get('vehicle')) ? params.get('vehicle')! : rows[0].vehicle.id;
  const row = rows.find((r) => r.vehicle.id === vid)!;
  const detailFrom = row.rt.detail[0]?.t ?? now;
  const trips = useMemo(() => engine.trips.filter((t) => t.vehicleId === vid && t.start >= detailFrom).reverse(), [vid, engine.trips.length, detailFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  const tripId = params.get('trip');
  const [win, setWin] = useState<'trip' | '1' | '3' | '6'>(tripId ? 'trip' : '3');
  const trip = trips.find((t) => t.id === tripId) ?? null;
  const range = win === 'trip' && trip ? { a: trip.start - 2 * MIN, b: trip.end + 2 * MIN } : { a: now - Number(win === 'trip' ? '3' : win) * HOUR, b: now };
  const samples = useMemo(() => row.rt.detail.filter((x) => x.t >= range.a && x.t <= range.b), [row, range.a, range.b]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pos, setPos] = useState(0); // fractional sample index
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<'1' | '4' | '10'>('4');
  useEffect(() => { setPos(0); setPlaying(false); }, [vid, tripId, win]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setPos((p) => { const n = p + 0.05 * Number(speed); if (n >= samples.length - 1) { setPlaying(false); return samples.length - 1; } return n; }), 50);
    return () => window.clearInterval(id);
  }, [playing, speed, samples.length]);

  const i = Math.min(samples.length - 1, Math.floor(pos));
  const cur = samples[i];
  const nxt = samples[Math.min(samples.length - 1, i + 1)];
  const p = cur && nxt ? lerp(cur, nxt, pos - i) : cur;
  const curT = cur && nxt ? cur.t + (nxt.t - cur.t) * (pos - i) : cur?.t;
  const path = samples.map((s) => ({ lat: s.lat, lng: s.lng }));
  const done = samples.slice(0, i + 1).map((s) => ({ lat: s.lat, lng: s.lng }));
  const gpsKm = sum(samples.slice(1).map((s, k) => haversineM(samples[k], s) / 1000));
  const canKm = samples.length > 1 && samples[0].odometer !== null ? samples[samples.length - 1].odometer! - samples[0].odometer! : null;

  return (
    <div className="ev-stack">
      <div className="ev-toolbar" style={{ marginBottom: 0 }}>
        <select className="ev-select" value={vid} onChange={(e) => setParams({ vehicle: e.target.value })}>{rows.map((r) => <option key={r.vehicle.id} value={r.vehicle.id}>{r.vehicle.id} · {r.vehicle.name}</option>)}</select>
        <Seg value={win} onChange={(w) => { setWin(w); if (w !== 'trip') setParams({ vehicle: vid }); }} options={[{ id: 'trip', label: 'Selected trip' }, { id: '1', label: 'Last 1 h' }, { id: '3', label: 'Last 3 h' }, { id: '6', label: 'Last 6 h' }]} />
        <span className="spacer" />
        <button className="ev-btn" onClick={() => setPos(0)}><SkipBack size={14} /></button>
        <button className="ev-btn ev-btn--primary" disabled={samples.length < 2} onClick={() => { if (pos >= samples.length - 1) setPos(0); setPlaying((x) => !x); }}>{playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Play</>}</button>
        <Seg value={speed} onChange={setSpeed} options={[{ id: '1', label: '1×' }, { id: '4', label: '4×' }, { id: '10', label: '10×' }]} />
      </div>
      <div className="ev-grid ev-grid-main">
        <Panel flush title={`${vid} replay`} sub={samples.length ? `${formatDateTime(range.a)} → ${formatDateTime(range.b)} · ${samples.length} one-minute samples` : 'No detailed data in window'}>
          <div style={{ height: 430 }}>
            <FleetMap site={row.site} legend={false} markers={p ? [{ id: vid, pos: p, color: cur ? STATUS_META[cur.chargeState === 'CHARGING' ? 'CHARGING' : (cur.speed ?? 0) > 1 ? 'RUNNING' : 'STOPPED'].color : '#000', label: vid.slice(3), ring: true }] : []}
              fitTo={path} paths={[{ id: 'full', points: path, color: '#FFFFFF', weight: 3, dashed: true, endpoints: true }, { id: 'done', points: done, color: '#22D3EE', weight: 5 }]} />
          </div>
          <div style={{ padding: '10px 16px' }}>
            <input type="range" min={0} max={Math.max(0, samples.length - 1)} step={0.01} value={pos} onChange={(e) => { setPos(Number(e.target.value)); setPlaying(false); }} style={{ width: '100%' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }} className="muted">
              <span>{samples[0] ? formatTime(samples[0].t) : ''}</span>
              <b style={{ color: 'var(--ev-text)' }}>{curT ? formatDateTime(curT) : ''}</b>
              <span>{samples.length ? formatTime(samples[samples.length - 1].t) : ''}</span>
            </div>
          </div>
        </Panel>
        <div className="ev-stack">
          <Panel title="At cursor" sub="Decoded values at the replay position">
            {cur ? (
              <dl className="ev-kv" style={{ gridTemplateColumns: '130px 1fr' }}>
                <dt>VCU state</dt><dd className="mono">{cur.vcuState}</dd>
                <dt>Speed</dt><dd>{fmtNum(cur.speed, 1)} km/h <SourceTag source="CAN" /></dd>
                <dt>SOC</dt><dd>{fmtNum(cur.soc, 1)}% <SourceTag source="CAN" /></dd>
                <dt>Battery power</dt><dd>{fmtNum(cur.powerKw, 1)} kW <SourceTag source="CALC" /></dd>
                <dt>Location</dt><dd>{cur.fence ? FENCE_BY_ID[cur.fence]?.name : 'Haul road'}</dd>
                <dt>Inverter temp</dt><dd>{cur.inverterTemp ?? '—'} °C</dd>
              </dl>
            ) : <div className="faint">—</div>}
          </Panel>
          <Panel title="Distance cross-check" sub="CAN odometer vs GPS path (never silently blended)">
            <dl className="ev-kv" style={{ gridTemplateColumns: '130px 1fr' }}>
              <dt>CAN odometer Δ</dt><dd>{canKm !== null ? `${fmtNum(canKm, 2)} km` : 'N/A'} <SourceTag source="CAN" /></dd>
              <dt>GPS path</dt><dd>{fmtNum(gpsKm, 2)} km <SourceTag source="GPS" /></dd>
              <dt>Difference</dt><dd>{canKm ? `${fmtNum(((gpsKm - canKm) / canKm) * 100, 1)}%` : '—'} <span className="faint" style={{ fontSize: 11.5 }}>(1-min GPS sampling cuts corners)</span></dd>
            </dl>
          </Panel>
          {trip && win === 'trip' && (
            <Panel title="Trip summary">
              <dl className="ev-kv" style={{ gridTemplateColumns: '130px 1fr' }}>
                <dt>Route</dt><dd>{trip.startFence ? FENCE_BY_ID[trip.startFence]?.name : '—'} → {trip.endFence ? FENCE_BY_ID[trip.endFence]?.name : '—'}</dd>
                <dt>Duration</dt><dd>{formatDuration(trip.end - trip.start)}</dd>
                <dt>Energy</dt><dd>{trip.energyKwh !== null ? `${fmtNum(trip.energyKwh, 2)} kWh` : 'N/A'}</dd>
                <dt>kWh/km</dt><dd>{trip.energyKwh !== null ? fmtNum(trip.energyKwh / trip.distanceKm, 2) : '—'}</dd>
              </dl>
            </Panel>
          )}
        </div>
      </div>
      <div className="ev-grid ev-grid-2">
        <Panel title="Speed & SOC" sub="Synchronised with the replay cursor"><TimeSeries height={190} data={samples as unknown as Record<string, number | null>[]} cursorX={curT} series={[{ key: 'speed', name: 'Speed', color: CHART.green, unit: 'km/h' }, { key: 'soc', name: 'SOC', color: CHART.blue, unit: '%', axis: 'right' }]} /></Panel>
        <Panel title="Battery power & inverter temperature"><TimeSeries height={190} data={samples as unknown as Record<string, number | null>[]} cursorX={curT} series={[{ key: 'powerKw', name: 'Power', color: CHART.purple, unit: 'kW', type: 'area' }, { key: 'inverterTemp', name: 'Inverter', color: CHART.red, unit: '°C', axis: 'right' }]} /></Panel>
      </div>
      <Panel flush title={`Trips for ${vid}`} sub="Within the 48 h detailed-data window · click Replay"><TripTable trips={trips} showVehicle={false} size={8} selected={tripId ?? undefined} onReplay={(t) => { setWin('trip'); setParams({ vehicle: vid, trip: t.id }); }} /></Panel>
    </div>
  );
}

// ---------------------------------------------------------------- trip log
function TripLog() {
  const { rows, engine, now } = useFleet();
  const [period, setPeriod] = useState<'1' | '7' | '14'>('1');
  const [vf, setVf] = useState('all');
  const ids = new Set(rows.map((r) => r.vehicle.id));
  const trips = useMemo(() => engine.trips.filter((t) => ids.has(t.vehicleId) && t.start >= now - Number(period) * DAY && (vf === 'all' || t.vehicleId === vf)).slice().reverse(),
    [engine.trips.length, period, vf, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const dist = sum(trips.map((t) => t.distanceKm));
  const withE = trips.filter((t) => t.energyKwh !== null);
  const exportCsv = () => downloadCsv(`ev-fleet-trips-${period}d.csv`, ['Vehicle', 'Start', 'End', 'Duration min', 'From', 'To', 'Distance km', 'Distance source', 'GPS km', 'Energy kWh', 'Energy basis', 'Regen kWh', 'SOC start', 'SOC end', 'Max speed'],
    trips.map((t: Trip) => [t.vehicleId, formatDateTime(t.start), formatDateTime(t.end), Math.round((t.end - t.start) / MIN), t.startFence ? FENCE_BY_ID[t.startFence]?.name : '', t.endFence ? FENCE_BY_ID[t.endFence]?.name : '', t.distanceKm.toFixed(3), t.distanceSource, t.gpsDistanceKm.toFixed(3), t.energyKwh?.toFixed(3) ?? 'N/A', t.energyBasis, t.regenKwh?.toFixed(3) ?? '', t.socStart ?? '', t.socEnd ?? '', t.maxSpeed.toFixed(1)]));
  return (
    <div className="ev-stack">
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))', marginBottom: 0 }}>
        <KpiCard icon={RouteIcon} tone="primary" label="Trips" value={trips.length.toLocaleString('en-IN')} sub="Movement-based trip logic" />
        <KpiCard icon={MapPin} tone="blue" label="Distance" value={fmtNum(dist, 0)} unit="km" sub="CAN odometer" />
        <KpiCard icon={Gauge} tone="purple" label="Energy per trip (avg)" value={fmtNum(sum(withE.map((t) => t.energyKwh!)) / Math.max(1, withE.length), 2)} unit="kWh" sub={`${trips.length - withE.length} trips suppressed (low coverage)`} />
        <KpiCard icon={Timer} tone="teal" label="Avg trip duration" value={formatDuration(sum(trips.map((t) => t.end - t.start)) / Math.max(1, trips.length))} />
      </div>
      <Panel flush title="Trip log" sub="Trip logic: starts when wheel speed exceeds the movement threshold, ends at the first stationary sample. Configurable per equipment use case."
        actions={<>
          <select className="ev-select" value={vf} onChange={(e) => setVf(e.target.value)}><option value="all">All vehicles</option>{rows.map((r) => <option key={r.vehicle.id}>{r.vehicle.id}</option>)}</select>
          <Seg value={period} onChange={setPeriod} options={[{ id: '1', label: '24 h' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} />
          <button className="ev-btn" onClick={exportCsv}><Download size={14} /> CSV</button>
        </>}>
        <TripTable trips={trips} size={15} />
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- utilisation
const SHIFTS = [{ id: 'A', label: 'Shift A (06–14)', from: 6, to: 14 }, { id: 'B', label: 'Shift B (14–22)', from: 14, to: 22 }, { id: 'C', label: 'Shift C (22–06)', from: 22, to: 30 }];
const shiftOf = (t: number) => { const h = istHour(t); return h >= 6 && h < 14 ? 'A' : h >= 14 && h < 22 ? 'B' : 'C'; };

function Utilisation() {
  const { rows, engine, now, th } = useFleet();
  const [period, setPeriod] = useState<'1' | '7' | '14'>('7');
  const days = dayKeys(now, Number(period));
  const data = rows.map((r) => {
    const t = fleetTotals(dailyFor(engine, [r.vehicle.id], days), '');
    const h = (m: number) => m / 60;
    return { v: r.vehicle.id, moving: h(t.minutes.moving), stopped: h(t.minutes.stopped), charging: h(t.minutes.charging), off: h(t.minutes.off), nodata: h(t.minutes.noData), util: t.utilisationPct, avail: t.availabilityPct, dist: t.distanceKm };
  });
  const fleet = fleetTotals(dailyFor(engine, rows.map((r) => r.vehicle.id), days), '');
  const ids = new Set(rows.map((r) => r.vehicle.id));
  const trips = engine.trips.filter((t) => ids.has(t.vehicleId) && t.start >= now - Number(period) * DAY);
  const shift = SHIFTS.map((s) => {
    const ts = trips.filter((t) => shiftOf(t.start) === s.id);
    const e = ts.filter((t) => t.energyKwh !== null);
    return { ...s, trips: ts.length, km: sum(ts.map((t) => t.distanceKm)), kwh: sum(e.map((t) => t.energyKwh!)), ekm: sum(e.map((t) => t.distanceKm)) };
  });
  const pg = usePaged(data, 20);
  return (
    <div className="ev-stack">
      <div className="ev-toolbar" style={{ marginBottom: 0 }}><span className="spacer" /><Seg value={period} onChange={setPeriod} options={[{ id: '1', label: 'Today' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} /></div>
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(5, minmax(0,1fr))', marginBottom: 0 }}>
        <KpiCard icon={Gauge} tone="primary" label="Fleet utilisation" value={fmtNum(fleet.utilisationPct, 1)} unit="%" sub="Operating time ÷ calendar time" tag={<SourceTag source="CALC" metric={{ label: 'Fleet utilisation', value: fleet.utilisationPct, unit: '%', source: 'CALC', formula: 'Σ operating minutes (VCU READY/DRIVE, not charging) ÷ Σ calendar minutes', note: 'Demo denominator = calendar time. Agree the production definition (e.g. scheduled shift hours, excluding planned maintenance) with the customer before use (brief §7).' }} />} />
        <KpiCard icon={RouteIcon} tone="green" label="Moving" value={fmtNum(fleet.minutes.moving / 60, 0)} unit="h" sub={`Speed > ${th.movingSpeedKmh} km/h`} />
        <KpiCard icon={Timer} tone="slate" label="Operating, stopped" value={fmtNum(fleet.minutes.stopped / 60, 0)} unit="h" sub="Ready, not moving" />
        <KpiCard icon={Timer} tone="blue" label="Charging" value={fmtNum(fleet.minutes.charging / 60, 0)} unit="h" sub="Charging-state signal" />
        <KpiCard icon={Timer} tone="red" label="No data" value={fmtNum(fleet.minutes.noData / 60, 1)} unit="h" sub="Device connectivity gaps" />
      </div>
      <Panel title="Time in state by vehicle" sub="Hours over the selected period · derived from VCU state, wheel speed and charging state">
        <div style={{ height: 290 }}>
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="v" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} unit="h" />
              <Tooltip content={<ChartTip unit="h" digits={1} />} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="moving" stackId="a" name="Moving" fill={CHART.green} />
              <Bar dataKey="stopped" stackId="a" name="Operating, stopped" fill={CHART.slate} />
              <Bar dataKey="charging" stackId="a" name="Charging" fill={CHART.blue} />
              <Bar dataKey="off" stackId="a" name="Key off" fill="#E2E8F0" />
              <Bar dataKey="nodata" stackId="a" name="No data" fill={CHART.red} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <div className="ev-grid ev-grid-2">
        <Panel flush title="Utilisation by vehicle">
          <table className="ev-table">
            <thead><tr><th>Vehicle</th><th className="r">Utilisation</th><th className="r">Moving h</th><th className="r">Stopped h</th><th className="r">Charging h</th><th className="r">Data availability</th></tr></thead>
            <tbody>{pg.slice.map((d) => <tr key={d.v}><td><b>{d.v}</b> <span className="faint">{VEHICLE_BY_ID[d.v].name}</span></td><td className="r num"><b>{fmtNum(d.util, 1)}%</b></td><td className="r num">{fmtNum(d.moving, 1)}</td><td className="r num">{fmtNum(d.stopped, 1)}</td><td className="r num">{fmtNum(d.charging, 1)}</td><td className="r num" style={{ color: d.avail < 97 ? 'var(--ev-orange)' : undefined }}>{fmtNum(d.avail, 1)}%</td></tr>)}</tbody>
          </table>
        </Panel>
        <Panel flush title="Distance & energy by shift" sub="Trips grouped by start time (IST)">
          <table className="ev-table">
            <thead><tr><th>Shift</th><th className="r">Trips</th><th className="r">Distance</th><th className="r">Energy</th><th className="r">kWh/km</th></tr></thead>
            <tbody>{shift.map((s) => <tr key={s.id}><td><b>{s.label}</b></td><td className="r num">{s.trips.toLocaleString('en-IN')}</td><td className="r num">{fmtNum(s.km, 0)} km</td><td className="r num">{fmtNum(s.kwh, 0)} kWh</td><td className="r num">{s.ekm ? fmtNum(s.kwh / s.ekm, 2) : '—'}</td></tr>)}</tbody>
          </table>
          <div style={{ padding: 14 }}><Callout tone="slate" icon={<Info size={15} />}>Shift windows follow the Site A three-shift pattern. They are configurable per site. Plant shuttles run 06:30–22:00.</Callout></div>
        </Panel>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- geofences
function Geofences() {
  const { rows, engine, now, sites } = useFleet();
  const [siteId, setSiteId] = useState(sites[0].id);
  const site = sites.find((s) => s.id === siteId) ?? sites[0];
  const ids = new Set(rows.map((r) => r.vehicle.id));
  const from = now - DAY;
  const visits = engine.visits.filter((v) => ids.has(v.vehicleId) && (v.exit ?? now) >= from && site.geofences.some((f) => f.id === v.fenceId));
  const summary = site.geofences.map((f) => {
    const vs = visits.filter((v) => v.fenceId === f.id);
    const dwell = vs.map((v) => (v.exit ?? now) - Math.max(v.enter, from));
    return { f, entries: vs.filter((v) => v.enter >= from).length, inside: vs.filter((v) => v.exit === null).length, total: sum(dwell), avg: dwell.length ? sum(dwell) / dwell.length : 0, vehicles: new Set(vs.map((v) => v.vehicleId)).size };
  });
  const recent = visits.slice().sort((a, b) => b.enter - a.enter);
  const pg = usePaged(recent, 10);
  const markers = rows.filter((r) => r.site.id === site.id && r.tel).map((r) => ({ id: r.vehicle.id, pos: { lat: r.tel!.lat, lng: r.tel!.lng }, color: STATUS_META[r.status].color, label: r.vehicle.id.slice(3), dim: r.status === 'OFFLINE' }));
  return (
    <div className="ev-stack">
      <div className="ev-grid ev-grid-main">
        <Panel flush title="Site map" sub={site.location} actions={sites.length > 1 && <Seg value={site.id} onChange={setSiteId} options={sites.map((s) => ({ id: s.id, label: s.short }))} />}>
          <div style={{ height: 400 }}><FleetMap site={site} markers={markers} /></div>
        </Panel>
        <Panel flush title="Zone activity · last 24 h" sub="Entries, vehicles currently inside and dwell time">
          <table className="ev-table">
            <thead><tr><th>Zone</th><th className="r">Entries</th><th className="r">Inside now</th><th className="r">Avg dwell</th><th className="r">Total time</th></tr></thead>
            <tbody>{summary.map((s) => <tr key={s.f.id}><td><b>{s.f.name}</b><span className="sub">{s.f.kind}</span></td><td className="r num">{s.entries}</td><td className="r">{s.inside ? <Badge tone="blue">{s.inside}</Badge> : <span className="faint">0</span>}</td><td className="r num">{formatDuration(s.avg)}</td><td className="r num">{formatDuration(s.total)}</td></tr>)}</tbody>
          </table>
        </Panel>
      </div>
      <Panel flush title="Geofence entry / exit log" sub="Time-stamped, per vehicle">
        <table className="ev-table">
          <thead><tr><th>Vehicle</th><th>Zone</th><th>Entered</th><th>Exited</th><th className="r">Time inside</th></tr></thead>
          <tbody>{pg.slice.map((v) => <tr key={v.id}><td><b>{v.vehicleId}</b></td><td>{FENCE_BY_ID[v.fenceId]?.name}</td><td>{formatDateTime(v.enter)}</td><td>{v.exit ? formatDateTime(v.exit) : <Badge tone="blue" dot>Inside</Badge>}</td><td className="r num">{formatDuration((v.exit ?? now) - v.enter)}</td></tr>)}</tbody>
        </table>
        <Pager {...pg} />
      </Panel>
    </div>
  );
}
