import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Sankey, Tooltip, XAxis, YAxis, Layer, Rectangle } from 'recharts';
import { BatteryCharging, Flame, Leaf, PlugZap, RotateCcw, Zap, Info, ThermometerSun } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { KpiCard } from '@/components/common/KpiCard';
import { Callout, Panel, Seg, Tabs } from '@/components/common/Panel';
import { SourceTag, EstimateTag, Badge } from '@/components/common/Badges';
import { MetricInline } from '@/components/common/MetricTile';
import { SocBar } from '@/components/common/SocBar';
import { ChartTip } from '@/components/common/ChartTip';
import { CHART } from '@/components/common/status';
import { dailyFor, dayKeys, efficiencyMetric, fleetTotals } from '@/domain/calc';
import { fmtNum, sum } from '@/utils/format';
import { formatDayKey } from '@/utils/time';
import { useUi } from '@/store/uiStore';

type Period = '1' | '7' | '14';
type Tab = 'energy' | 'flow' | 'health';
const PALETTE = [CHART.primary, CHART.green, CHART.orange, CHART.blue, CHART.purple, CHART.teal, CHART.red, '#B45309', '#0EA5E9', '#DB2777', '#65A30D', '#475569'];

export function EnergyPage() {
  const { rows, engine, now, th } = useFleet();
  const nav = useNavigate();
  const showMath = useUi((s) => s.showMath);
  const [period, setPeriod] = useState<Period>('7');
  const [tab, setTab] = useState<Tab>('energy');
  const ids = rows.map((r) => r.vehicle.id);
  const days = dayKeys(now, Number(period));
  const all14 = dayKeys(now, 14);
  const v = engine.version;
  const periodRows = useMemo(() => dailyFor(engine, ids, days), [v, period, ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = fleetTotals(periodRows, period === '1' ? 'Today (IST)' : `Last ${period} days`);
  const regenPct = totals.energyKwh ? (totals.regenKwh / totals.energyKwh) * 100 : 0;
  const statPct = totals.energyKwh ? (totals.stationaryKwh / totals.energyKwh) * 100 : 0;

  const trend = useMemo(() => all14.map((d) => {
    const rs = dailyFor(engine, ids, [d]);
    const t = fleetTotals(rs, d);
    return { day: formatDayKey(d), energy: t.energyKwh, distance: t.distanceKm, eff: t.efficiency.value, regen: t.regenKwh };
  }), [v, ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const perVehicle = rows.map((r) => {
    const ds = periodRows.filter((d) => d.vehicleId === r.vehicle.id);
    const dist = sum(ds.map((d) => d.distanceKm));
    const en = sum(ds.map((d) => d.energyOutKwh));
    const cov = ds.length ? sum(ds.map((d) => d.energyCoverage * d.received)) / Math.max(1, sum(ds.map((d) => d.received))) : 0;
    const basis = r.model.signals.includes('cumDischarge') ? 'Δ BMS cumulative discharge counter (CAN)' : '∫ pack V × I over 1-min samples (calculated)';
    return {
      r, dist, en, regen: sum(ds.map((d) => d.regenKwh)), stat: sum(ds.map((d) => d.stationaryKwh)), charged: sum(ds.map((d) => d.energyInKwh)), cov, basis,
      eff: efficiencyMetric(dist, en, basis, period === '1' ? 'Today' : `Last ${period} days`, cov),
    };
  });

  return (
    <div>
      <div className="ev-toolbar">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'energy', label: 'Fleet energy & efficiency' }, { id: 'flow', label: 'Energy flow' }, { id: 'health', label: 'Battery health & thermal' }]} />
        <span className="spacer" />
        {tab !== 'health' && <Seg value={period} onChange={setPeriod} options={[{ id: '1', label: 'Today' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} />}
      </div>

      {tab !== 'health' && (
        <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
          <KpiCard icon={Zap} tone="purple" label="Energy consumed" value={fmtNum(totals.energyKwh, 0)} unit="kWh" sub="Discharge from pack" tag={<SourceTag source="CALC" metric={{ label: 'Energy consumed', value: totals.energyKwh, unit: 'kWh', digits: 0, source: 'CALC', formula: 'Σ per-vehicle discharge energy over the period', basis: 'BMS cumulative discharge counter where exposed; otherwise ∫ V × I dt', coverage: totals.expected ? (totals.received / totals.expected) * 100 : 0 }} />} />
          <KpiCard icon={Leaf} tone="teal" label="Fleet efficiency" value={totals.efficiency.value === null ? 'N/A' : fmtNum(totals.efficiency.value, 2)} unit="km/kWh" sub={totals.efficiency.value ? `${fmtNum(1 / totals.efficiency.value, 2)} kWh/km energy intensity` : ''} onClick={() => showMath(totals.efficiency)} tag={<SourceTag source="CALC" metric={totals.efficiency} />} />
          <KpiCard icon={RotateCcw} tone="green" label="Regen recovered" value={fmtNum(totals.regenKwh, 0)} unit="kWh" sub={`${fmtNum(regenPct, 1)}% of discharge energy`} tag={<SourceTag source="CALC" metric={{ label: 'Regenerative energy', value: totals.regenKwh, unit: 'kWh', digits: 0, source: 'CALC', formula: 'Σ Δ VCU regen counter (EVD-35) + Σ ∫ negative pack power while moving (other models)', note: 'Never derived from brake events alone (brief §4.3).' }} />} />
          <KpiCard icon={Flame} tone="orange" label="Stationary consumption" value={fmtNum(totals.stationaryKwh, 0)} unit="kWh" sub={`${fmtNum(statPct, 1)}% · ready but not moving`} tag={<SourceTag source="CALC" metric={{ label: 'Stationary consumption', value: totals.stationaryKwh, unit: 'kWh', digits: 0, source: 'CALC', formula: 'Energy delta while VCU state is READY/DRIVE and speed ≤ movement threshold', note: `Labelled "stationary consumption", not "idle loss": for loaders it includes productive hydraulic work at the face. Movement threshold ${th.movingSpeedKmh} km/h.` }} />} />
          <KpiCard icon={PlugZap} tone="blue" label="Energy charged" value={fmtNum(totals.chargedKwh, 0)} unit="kWh" sub="Into the pack (vehicle side)" tag={<SourceTag source="CALC" />} />
          <KpiCard icon={BatteryCharging} tone="primary" label="Distance" value={fmtNum(totals.distanceKm, 0)} unit="km" sub="Σ CAN odometer deltas" tag={<SourceTag source="CALC" />} />
        </div>
      )}

      {tab === 'energy' && (
        <div className="ev-stack">
          <Panel title="Daily energy & efficiency" sub="Last 14 days · bars: kWh consumed / km · line: fleet km/kWh (Σkm ÷ ΣkWh, never averaged ratios)">
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <ComposedChart data={trend} margin={{ top: 6, right: 0, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} />
                  <YAxis yAxisId="l" tickLine={false} axisLine={false} />
                  <YAxis yAxisId="r" orientation="right" tickLine={false} axisLine={false} domain={[0, 'auto']} />
                  <Tooltip content={<ChartTip unit={{ energy: 'kWh', distance: 'km', eff: 'km/kWh', regen: 'kWh' }} digits={1} />} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="l" dataKey="energy" name="Energy consumed" fill={CHART.purple} radius={[4, 4, 0, 0]} />
                  <Bar yAxisId="l" dataKey="distance" name="Distance" fill={CHART.blue} radius={[4, 4, 0, 0]} />
                  <Line yAxisId="r" dataKey="eff" name="km/kWh" stroke={CHART.teal} strokeWidth={2.2} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel flush title="Vehicle energy comparison" sub="Same period and same definitions for every vehicle · measurement basis and data coverage shown">
            <div className="ev-table-wrap">
              <table className="ev-table">
                <thead><tr><th>Vehicle</th><th>SOC</th><th className="r">Distance</th><th className="r">Energy</th><th className="r">km/kWh</th><th className="r">kWh/km</th><th className="r">Regen</th><th className="r">Stationary</th><th>Measurement basis</th><th className="r">Coverage</th><th className="r">Est. range</th></tr></thead>
                <tbody>
                  {perVehicle.map((p) => (
                    <tr key={p.r.vehicle.id} className="click" onClick={() => nav(`/app/vehicles/${p.r.vehicle.id}`)}>
                      <td><b>{p.r.vehicle.id}</b><span className="sub">{p.r.model.id} · {p.r.site.short}</span></td>
                      <td><SocBar soc={p.r.tel?.soc ?? null} low={th.lowSoc} /></td>
                      <td className="r num">{fmtNum(p.dist, 0)} km</td>
                      <td className="r num">{fmtNum(p.en, 0)} kWh</td>
                      <td className="r"><MetricInline m={p.eff} /></td>
                      <td className="r num">{p.dist > 1 ? fmtNum(p.en / p.dist, 2) : '—'}</td>
                      <td className="r num">{fmtNum(p.regen, 0)} kWh <SourceTag source={p.r.model.signals.includes('cumRegen') ? 'CAN' : 'CALC'} /></td>
                      <td className="r num">{p.en ? fmtNum((p.stat / p.en) * 100, 0) : 0}%</td>
                      <td style={{ fontSize: 12 }}>{p.basis}</td>
                      <td className="r num"><span style={{ color: p.cov < 95 ? 'var(--ev-orange)' : undefined }}>{fmtNum(p.cov, 1)}%</span></td>
                      <td className="r">{p.r.range.value !== null ? <MetricInline m={p.r.range} /> : <span className="faint" style={{ fontSize: 12 }} title={p.r.range.unavailableReason}>N/A</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ev-pager" style={{ justifyContent: 'flex-start', gap: 10 }}>
              <Info size={14} /> Shuttles (EVS-12) expose no energy counters, so energy is integrated from V × I and loses intervals with missing data. Coverage below 80% suppresses km/kWh. <EstimateTag />
            </div>
          </Panel>
        </div>
      )}

      {tab === 'flow' && <EnergyFlow totals={totals} perVehicle={perVehicle} />}
      {tab === 'health' && <BatteryHealth rows={rows} engine={engine} days={all14} />}
    </div>
  );
}

function EnergyFlow({ totals, perVehicle }: { totals: ReturnType<typeof fleetTotals>; perVehicle: { r: { vehicle: { id: string }; model: { type: string } }; en: number; stat: number; regen: number; charged: number }[] }) {
  const byType = (t: string) => perVehicle.filter((p) => p.r.model.type === t);
  const traction = Math.max(0, totals.energyKwh - totals.stationaryKwh);
  const types = ['Dumper', 'Loader', 'Shuttle'].map((t) => ({ t, en: sum(byType(t).map((p) => p.en)), stat: sum(byType(t).map((p) => p.stat)) })).filter((x) => x.en > 0);
  const nodes = [
    { name: 'Charging (into pack)' }, { name: 'Regen recovered' }, { name: 'Battery packs' },
    ...types.map((x) => ({ name: `${x.t}s` })),
    { name: 'Driving (moving)' }, { name: 'Stationary (operating)' },
  ];
  const iPack = 2, iMove = 3 + types.length, iStat = iMove + 1;
  const links = [
    { source: 0, target: iPack, value: Math.max(1, totals.chargedKwh - totals.regenKwh) },
    { source: 1, target: iPack, value: Math.max(1, totals.regenKwh) },
    ...types.map((x, i) => ({ source: iPack, target: 3 + i, value: Math.max(1, x.en) })),
    ...types.flatMap((x, i) => [{ source: 3 + i, target: iMove, value: Math.max(1, x.en - x.stat) }, { source: 3 + i, target: iStat, value: Math.max(1, x.stat) }]),
  ];
  const colors = [CHART.blue, CHART.green, CHART.primary, CHART.orange, CHART.purple, CHART.teal, CHART.slate, CHART.red];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const NodeShape = (p: any) => (
    <Layer key={`n${p.index}`}>
      <Rectangle x={p.x} y={p.y} width={p.width} height={p.height} fill={colors[p.index % colors.length]} fillOpacity={0.95} radius={3} />
      <text x={p.x < 400 ? p.x + p.width + 8 : p.x - 8} y={p.y + p.height / 2} textAnchor={p.x < 400 ? 'start' : 'end'} dominantBaseline="middle" fontSize={12.5} fontWeight={600} fill="#172033">{p.payload.name}</text>
      <text x={p.x < 400 ? p.x + p.width + 8 : p.x - 8} y={p.y + p.height / 2 + 15} textAnchor={p.x < 400 ? 'start' : 'end'} dominantBaseline="middle" fontSize={11} fill="#697386">{fmtNum(p.payload.value, 0)} kWh</text>
    </Layer>
  );
  return (
    <div className="ev-grid ev-grid-main">
      <Panel title="Fleet energy flow" sub="Where battery energy came from and where it went (vehicle-side, from CAN signals)">
        <div style={{ height: 420 }}>
          <ResponsiveContainer>
            <Sankey data={{ nodes, links }} node={<NodeShape />} nodePadding={36} nodeWidth={14} margin={{ top: 10, bottom: 10, left: 10, right: 150 }} link={{ stroke: '#C7CBF8', strokeOpacity: 0.55 }}>
              <Tooltip content={<ChartTip unit="kWh" digits={0} />} />
            </Sankey>
          </ResponsiveContainer>
        </div>
      </Panel>
      <div className="ev-stack">
        <Panel title="How to read this">
          <div className="ev-stack" style={{ gap: 10, fontSize: 13 }}>
            <div><b>Driving vs stationary</b> is split by the VCU state and wheel speed: {fmtNum(traction, 0)} kWh moving, {fmtNum(totals.stationaryKwh, 0)} kWh stationary.</div>
            <div><b>Stationary</b> is not called "idle loss". Loaders do productive hydraulic work while stationary at the face.</div>
            <div><b>Regen</b> comes from the VCU regen counter on EVD-35, and from signed pack power elsewhere. It is never inferred from brake events.</div>
          </div>
        </Panel>
        <Callout tone="orange" icon={<Info size={15} />}>
          Charger-side grid energy, charging losses and tariffs are <b>not shown</b>. They need a charger or meter API (brief §11). Charging here is energy accepted by the pack.
        </Callout>
      </div>
    </div>
  );
}

function BatteryHealth({ rows, engine, days }: { rows: ReturnType<typeof useFleet>['rows']; engine: ReturnType<typeof useFleet>['engine']; days: string[] }) {
  const spreadTrend = days.map((d) => {
    const o: Record<string, number | string | null> = { day: formatDayKey(d) };
    rows.forEach((r) => { o[r.vehicle.id] = engine.daily.get(`${r.vehicle.id}|${d}`)?.tSpreadMax ?? null; });
    return o;
  });
  const flagged = rows.filter((r) => r.tel?.battTmax != null && r.tel?.battTmin != null && r.tel.battTmax - r.tel.battTmin >= 6);
  return (
    <div className="ev-stack">
      <div className="ev-grid ev-grid-main">
        <Panel title="Pack temperature spread – daily max" sub="Max sensor − min sensor (BMS). A widening spread is an early maintenance signal, not a diagnosis.">
          <div style={{ height: 280 }}>
            <ResponsiveContainer>
              <LineChart data={spreadTrend} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} unit="°" />
                <Tooltip content={<ChartTip unit="°C" digits={0} />} />
                {rows.map((r, i) => <Line key={r.vehicle.id} dataKey={r.vehicle.id} name={r.vehicle.id} stroke={PALETTE[i % PALETTE.length]} strokeWidth={r.vehicle.scenario === 'thermalSpread' ? 3 : 1.2} strokeOpacity={r.vehicle.scenario === 'thermalSpread' ? 1 : 0.45} dot={false} connectNulls={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <div className="ev-stack">
          <Panel title="Thermal watch-list" sub="Current spread ≥ 6 °C" icon={<ThermometerSun size={15} />}>
            {flagged.length === 0 ? <div className="faint">No vehicles above the watch level.</div> : flagged.map((r) => (
              <div key={r.vehicle.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                <b>{r.vehicle.id}</b><span className="muted">{r.vehicle.name}</span><span style={{ flex: 1 }} />
                <Badge tone="orange">{(r.tel!.battTmax! - r.tel!.battTmin!)} °C spread</Badge>
              </div>
            ))}
          </Panel>
          <Callout tone="slate" icon={<Info size={15} />}>
            Individual cell voltages and cell temperatures are not shown. They are only available if the BMS exposes them on the accessible CAN network. The trend uses the min/max/avg aggregates the BMS broadcasts.
          </Callout>
        </div>
      </div>
      <Panel flush title="Battery health" sub="SOH is shown only when the BMS reports it. Cognecto does not infer SOH, remaining useful life or cycle count from demo data.">
        <div className="ev-table-wrap">
          <table className="ev-table">
            <thead><tr><th>Vehicle</th><th>Chemistry</th><th className="r">Nominal</th><th className="r">OEM usable</th><th className="r">SOH</th><th className="r">Temp min / avg / max</th><th className="r">Sensors</th><th className="r">Spread</th><th>Notes</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.vehicle.id}>
                  <td><b>{r.vehicle.id}</b><span className="sub">{r.model.id}</span></td>
                  <td>{r.model.chemistry} · {r.model.cellsSeries}s</td>
                  <td className="r num">{r.model.nominalKwh} kWh</td>
                  <td className="r num">{r.model.usableKwh ? `${r.model.usableKwh} kWh` : <span className="faint">Not supplied</span>}</td>
                  <td className="r">{r.tel?.soh != null ? <span className="num">{fmtNum(r.tel.soh, 1)}% <SourceTag source="CAN" /></span> : <span className="faint" style={{ fontSize: 12 }}>Not exposed <SourceTag source="NA" /></span>}</td>
                  <td className="r num">{r.tel ? `${r.tel.battTmin ?? '—'} / ${r.tel.battTavg ?? '—'} / ${r.tel.battTmax ?? '—'} °C` : '—'}</td>
                  <td className="r num">{r.model.battSensors}</td>
                  <td className="r num">{r.tel?.battTmax != null && r.tel?.battTmin != null ? `${r.tel.battTmax - r.tel.battTmin} °C` : '—'}</td>
                  <td style={{ fontSize: 12 }} className="muted">{r.vehicle.scenario === 'thermalSpread' ? 'Spread widening over 14 days – inspect cooling plate / sensor' : r.tel?.soh == null ? 'SOH not in signal map' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
