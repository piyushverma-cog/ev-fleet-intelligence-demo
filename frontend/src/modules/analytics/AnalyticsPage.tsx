import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Bar, BarChart, Cell, ReferenceLine } from 'recharts';
import { Lightbulb, TrendingUp, Thermometer, WifiOff, Zap, Info } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { Callout, Panel, Seg, Tabs } from '@/components/common/Panel';
import { Badge, SourceTag } from '@/components/common/Badges';
import { CHART } from '@/components/common/status';
import { dailyFor, dayKeys, fleetTotals } from '@/domain/calc';
import { fmtNum, mean, median } from '@/utils/format';
import { HOUR, formatTime, istHourKey } from '@/utils/time';
import { MODELS } from '@/sim/catalog';

type Tab = 'insights' | 'bench' | 'quality';
const MODEL_COLORS: Record<string, string> = { 'EVD-35': CHART.orange, 'EVL-25': CHART.purple, 'EVS-12': CHART.teal };

export function AnalyticsPage() {
  const [tab, setTab] = useState<Tab>('insights');
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'insights', label: 'Exception insights' }, { id: 'bench', label: 'Vehicle benchmarking' }, { id: 'quality', label: 'Data quality heatmap' }]} />
      {tab === 'insights' && <Insights />}
      {tab === 'bench' && <Bench />}
      {tab === 'quality' && <Quality />}
    </div>
  );
}

interface Insight { icon: typeof Zap; tone: 'orange' | 'red' | 'purple' | 'blue' | 'teal'; title: string; body: string; vehicle?: string; basis: string }

function Insights() {
  const { rows, engine, now, th } = useFleet();
  const nav = useNavigate();
  const insights = useMemo(() => {
    const out: Insight[] = [];
    const ids = new Set(rows.map((r) => r.vehicle.id));
    // 1. energy anomalies (analytics alerts)
    const anomalies = engine.alerts.filter((a) => a.kind === 'ENERGY_ANOMALY' && ids.has(a.vehicleId));
    const byV = new Map<string, number>();
    anomalies.forEach((a) => byV.set(a.vehicleId, (byV.get(a.vehicleId) ?? 0) + 1));
    for (const [v, n] of byV) {
      const last = anomalies.filter((a) => a.vehicleId === v).pop()!;
      out.push({ icon: Zap, tone: 'orange', vehicle: v, title: `${v} uses more energy per km than its peers`, body: `${n} day${n > 1 ? 's' : ''} flagged. Latest: ${last.detail.replace(' Analytics alert – not a safety alarm.', '')} Possible causes to check: tyre pressure, brake drag, payload or route changes.`, basis: 'Daily kWh/km vs median of same-model vehicles at the same site · threshold ' + th.energyAnomalyPct + '%' });
    }
    // 2. thermal spread trend
    const days = dayKeys(now, 14);
    for (const r of rows) {
      const ds = days.map((d) => engine.daily.get(`${r.vehicle.id}|${d}`)?.tSpreadMax).filter((x): x is number => x !== null && x !== undefined);
      if (ds.length < 8) continue;
      const first = mean(ds.slice(0, 3)), last = mean(ds.slice(-3));
      if (last - first >= 2) out.push({ icon: Thermometer, tone: 'red', vehicle: r.vehicle.id, title: `${r.vehicle.id} pack temperature spread is widening`, body: `Daily max spread rose from ${fmtNum(first, 1)} °C to ${fmtNum(last, 1)} °C over 14 days. Schedule an inspection of the cooling plate, coolant flow and temperature sensors. This is a trend, not a diagnosis.`, basis: 'BMS max − min temperature, daily maximum (first 3 vs last 3 days)' });
    }
    // 3. derating / hot inverter
    for (const r of rows) {
      if ((r.tel?.inverterTemp ?? 0) > th.inverterTempHigh && r.freshness !== 'OFFLINE') {
        const moving = r.rt.detail.filter((x) => x.t >= now - 2 * HOUR && (x.speed ?? 0) > 3);
        const avg = mean(moving.map((x) => x.speed!));
        out.push({ icon: TrendingUp, tone: 'red', vehicle: r.vehicle.id, title: `${r.vehicle.id} inverter running hot – reduced haul speed`, body: `Inverter at ${r.tel!.inverterTemp} °C (demo limit ${th.inverterTempHigh} °C) with an active MCU code. Average moving speed over the last 2 h is ${fmtNum(avg, 1)} km/h, consistent with power derating. Check inverter coolant flow.`, basis: 'MCU inverter temperature + DM1 + wheel speed (CAN)' });
      }
    }
    // 4. data availability
    for (const r of rows) {
      let exp = 0, rec = 0;
      for (let h = istHourKey(now - 48 * HOUR); h <= istHourKey(now); h++) { const x = engine.hourly.get(`${r.vehicle.id}|${h}`); if (x) { exp += x.expected; rec += x.received; } }
      const pct = exp ? (rec / exp) * 100 : 100;
      if (r.freshness === 'OFFLINE') out.push({ icon: WifiOff, tone: 'blue', vehicle: r.vehicle.id, title: `${r.vehicle.id} telematics device offline`, body: `No valid message since ${formatTime(r.lastSeen)} IST. The vehicle may still be operating. This is a connectivity status, not an ECU fault. Check device power, SIM and antenna.`, basis: 'Last valid device message vs offline threshold' });
      else if (pct < 97) out.push({ icon: WifiOff, tone: 'blue', vehicle: r.vehicle.id, title: `${r.vehicle.id} data availability ${fmtNum(pct, 1)}% (48 h)`, body: r.vehicle.scenario === 'delayed' ? 'Telemetry arrives in delayed batches (~2–3 min late) with frequent gaps. Likely weak cellular backhaul on this unit.' : 'Gaps cluster on Haul Road North around the pit section – a cellular coverage dead-zone. Consider store-and-forward buffering on the device.', basis: 'Received ÷ expected 1-min intervals, last 48 h' });
    }
    return out;
  }, [engine.version, rows.length, th]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ev-stack">
      <Callout tone="purple" icon={<Lightbulb size={15} />}>Rule-based exceptions generated from the decoded data. They show trends and deviations. They are <b>not</b> predictive failure diagnoses, which need validated models and labelled history (brief §11, phase 4).</Callout>
      <div className="ev-grid ev-grid-2">
        {insights.map((x, i) => (
          <div key={i} className="ev-card" style={{ padding: 16, display: 'flex', gap: 14, cursor: x.vehicle ? 'pointer' : undefined }} onClick={() => x.vehicle && nav(`/app/vehicles/${x.vehicle}`)}>
            <div className="ev-kpi-icon" style={{ color: `var(--ev-${x.tone})`, background: `var(--ev-${x.tone}-soft)`, flexShrink: 0 }}><x.icon size={17} /></div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{x.title}</div>
              <div style={{ fontSize: 13, color: 'var(--ev-text-muted)', margin: '4px 0 8px', lineHeight: 1.5 }}>{x.body}</div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><SourceTag source="CALC" /><span className="faint" style={{ fontSize: 11.5 }}>{x.basis}</span></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Bench() {
  const { rows, engine, now } = useFleet();
  const nav = useNavigate();
  const [period, setPeriod] = useState<'7' | '14'>('7');
  const days = dayKeys(now, Number(period));
  const pts = rows.map((r) => {
    const t = fleetTotals(dailyFor(engine, [r.vehicle.id], days), '');
    return { v: r.vehicle.id, model: r.model.id, util: t.utilisationPct, eff: t.efficiency.value, intensity: t.efficiency.value ? 1 / t.efficiency.value : null, dist: t.distanceKm };
  }).filter((p) => p.dist > 20);
  const byModel = MODELS.map((m) => ({ m, pts: pts.filter((p) => p.model === m.id && p.intensity !== null) })).filter((x) => x.pts.length);
  const bars = byModel.flatMap(({ m, pts: ps }) => {
    const med = median(ps.map((p) => p.intensity!));
    return ps.map((p) => ({ v: p.v, model: m.id, intensity: p.intensity!, dev: ((p.intensity! - med) / med) * 100, med }));
  });
  return (
    <div className="ev-stack">
      <div className="ev-toolbar" style={{ marginBottom: 0 }}><span className="muted" style={{ fontSize: 12.5 }}>Vehicles are compared only within the same model and with the same definitions.</span><span className="spacer" /><Seg value={period} onChange={setPeriod} options={[{ id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} /></div>
      <div className="ev-grid ev-grid-2">
        <Panel title="Efficiency vs utilisation" sub="Bubble size = distance · x: utilisation % · y: kWh/km (lower is better)">
          <div style={{ height: 320 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 10, right: 16, left: -6, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} />
                <XAxis type="number" dataKey="util" name="Utilisation" unit="%" tickLine={false} axisLine={false} domain={[0, 100]} />
                <YAxis type="number" dataKey="intensity" name="kWh/km" tickLine={false} axisLine={false} />
                <ZAxis type="number" dataKey="dist" range={[60, 500]} name="Distance (km)" />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} formatter={(v: number) => fmtNum(v, 2)} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {byModel.map(({ m, pts: ps }) => <Scatter key={m.id} name={m.id} data={ps} fill={MODEL_COLORS[m.id]} fillOpacity={0.75} onClick={(d: { v?: string }) => d.v && nav(`/app/vehicles/${d.v}`)} />)}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Deviation from model median" sub="kWh/km vs the median of the same model · positive = uses more energy">
          <div style={{ height: 320 }}>
            <ResponsiveContainer>
              <BarChart data={bars} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={CHART.grid} />
                <XAxis type="number" unit="%" tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="v" tickLine={false} axisLine={false} width={50} />
                <Tooltip formatter={(v: number) => `${fmtNum(v, 1)}%`} />
                <ReferenceLine x={0} stroke="#94A3B8" />
                <Bar dataKey="dev" name="Deviation" radius={3}>{bars.map((b) => <Cell key={b.v} fill={b.dev > 15 ? CHART.red : b.dev > 5 ? CHART.orange : CHART.green} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <Panel flush title="Benchmark table">
        <table className="ev-table">
          <thead><tr><th>Vehicle</th><th>Model</th><th className="r">Distance</th><th className="r">Utilisation</th><th className="r">km/kWh</th><th className="r">kWh/km</th><th className="r">Model median</th><th className="r">Deviation</th><th /></tr></thead>
          <tbody>{bars.sort((a, b) => b.dev - a.dev).map((b) => { const p = pts.find((x) => x.v === b.v)!; return (
            <tr key={b.v} className="click" onClick={() => nav(`/app/vehicles/${b.v}`)}><td><b>{b.v}</b></td><td>{b.model}</td><td className="r num">{fmtNum(p.dist, 0)} km</td><td className="r num">{fmtNum(p.util, 1)}%</td><td className="r num">{fmtNum(p.eff, 3)}</td><td className="r num">{fmtNum(b.intensity, 2)}</td><td className="r num">{fmtNum(b.med, 2)}</td><td className="r num" style={{ color: b.dev > 15 ? 'var(--ev-red)' : undefined, fontWeight: 600 }}>{b.dev > 0 ? '+' : ''}{fmtNum(b.dev, 1)}%</td><td>{b.dev > 15 && <Badge tone="red">Outlier</Badge>}</td></tr>
          ); })}</tbody>
        </table>
      </Panel>
    </div>
  );
}

function Quality() {
  const { rows, engine, now } = useFleet();
  const hours = Array.from({ length: 48 }, (_, i) => istHourKey(now - (47 - i) * HOUR));
  const color = (p: number | null) => (p === null ? '#F1F4F9' : p >= 99 ? '#43A566' : p >= 95 ? '#8FD19E' : p >= 80 ? '#F6C177' : p > 0 ? '#E77A2D' : '#D85850');
  return (
    <div className="ev-stack">
      <Panel title="Data availability · vehicle × hour (last 48 h)" sub="Received ÷ expected 1-minute reporting intervals. Separates device connectivity problems from vehicle faults."
        actions={<div style={{ display: 'flex', gap: 10, fontSize: 11.5, color: 'var(--ev-text-muted)' }}>{[['≥99%', 99], ['95–99%', 96], ['80–95%', 85], ['<80%', 50], ['0%', 0]].map(([l, p]) => <span key={l} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><i style={{ width: 11, height: 11, borderRadius: 2, background: color(p as number), display: 'inline-block' }} />{l}</span>)}</div>}>
        <div className="ev-heat" style={{ gridTemplateColumns: `120px repeat(48, minmax(0,1fr)) 64px` }}>
          <span />
          {hours.map((h, i) => <span key={h} style={{ fontSize: 9.5, color: 'var(--ev-text-faint)', textAlign: 'center' }}>{i % 6 === 0 ? formatTime(h * HOUR - 5.5 * HOUR) : ''}</span>)}
          <span style={{ fontSize: 10.5, color: 'var(--ev-text-faint)', textAlign: 'right' }}>48 h</span>
          {rows.map((r) => {
            let e = 0, rc = 0;
            return (
              <Fragment key={r.vehicle.id}>
                <span className="ev-heat-label"><b style={{ color: 'var(--ev-text)', marginRight: 6 }}>{r.vehicle.id}</b>{r.model.type}</span>
                {hours.map((h) => {
                  const x = engine.hourly.get(`${r.vehicle.id}|${h}`);
                  const p = x ? (x.received / x.expected) * 100 : null;
                  if (x) { e += x.expected; rc += x.received; }
                  return <div key={h} className="ev-heat-cell" style={{ background: color(p) }} title={`${r.vehicle.id} · ${formatTime(h * HOUR - 5.5 * HOUR)} · ${p === null ? 'no expectation' : `${fmtNum(p, 1)}% (${x!.received}/${x!.expected})`}`} />;
                })}
                <span className="num" style={{ fontSize: 12, textAlign: 'right', fontWeight: 600 }}>{e ? fmtNum((rc / e) * 100, 1) : '—'}%</span>
              </Fragment>
            );
          })}
        </div>
      </Panel>
      <Callout tone="blue" icon={<Info size={15} />}>Device offline or stale data alerts are kept separate from ECU faults. A gap means the platform did not receive data. It does not mean the vehicle stopped. Energy from cumulative counters stays accurate across gaps; integrated V×I estimates lose the missing intervals, and coverage is reported.</Callout>
    </div>
  );
}
