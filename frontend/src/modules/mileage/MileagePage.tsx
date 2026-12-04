import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, IndianRupee, Info, Pickaxe, Bus, Truck, TrendingDown, TrendingUp, Trophy, Lightbulb } from 'lucide-react';
import { useFleet, type FleetRow } from '@/store/useFleet';
import { Callout, Panel, Seg } from '@/components/common/Panel';
import { Badge, EstimateTag, SourceTag } from '@/components/common/Badges';
import { ChartTip } from '@/components/common/ChartTip';
import { CHART } from '@/components/common/status';
import { dayKeys } from '@/domain/calc';
import type { DailyStats, VehicleModel } from '@/domain/types';
import { fmtNum, median, sum } from '@/utils/format';
import { formatDayKey } from '@/utils/time';
import { downloadCsv } from '@/utils/csv';

type Period = '1' | '7' | '14';
type Unit = 'kmkwh' | 'kwhkm';
const MIN_COVERAGE = 80;
const LINE_COLORS = [CHART.primary, CHART.orange, CHART.teal, CHART.purple, CHART.blue, CHART.red, CHART.green];
const CLASS_ICON: Record<string, typeof Truck> = { Dumper: Truck, Loader: Pickaxe, Shuttle: Bus };

/** Per-vehicle mileage over the selected period. Ratios are always Σkm ÷ ΣkWh, never averages of ratios. */
interface VStat {
  row: FleetRow;
  km: number; kwh: number; driveKwh: number; idleKwh: number; regenKwh: number;
  opH: number; movH: number; coverage: number; days: number;
  kmPerKwh: number | null; kwhPerKm: number | null; kwhPerOpH: number | null; avgKmh: number | null;
  series: { day: string; v: number | null }[];
}

/** Loaders are compared on kWh per operating hour (lower is better); travel vehicles on km/kWh. */
const isWorkMachine = (m: VehicleModel) => m.type === 'Loader';
const score = (s: VStat) => (isWorkMachine(s.row.model) ? s.kwhPerOpH : s.kmPerKwh);

function stats(row: FleetRow, ds: DailyStats[], days: string[]): VStat {
  const ok = ds.filter((d) => d.energyCoverage >= MIN_COVERAGE && d.distanceKm > 0.5);
  const km = sum(ok.map((d) => d.distanceKm));
  const kwh = sum(ok.map((d) => d.energyOutKwh));
  const idleKwh = sum(ok.map((d) => d.stationaryKwh));
  const regenKwh = sum(ok.map((d) => d.regenKwh));
  const opH = sum(ok.map((d) => d.minutes.operating)) / 60;
  const movH = sum(ok.map((d) => d.minutes.moving)) / 60;
  const rec = sum(ds.map((d) => d.received));
  const coverage = rec ? sum(ds.map((d) => d.energyCoverage * d.received)) / rec : 0;
  const series = days.map((day) => {
    const d = ds.find((x) => x.day === day);
    if (!d || d.energyCoverage < MIN_COVERAGE || d.energyOutKwh <= 0.1) return { day, v: null };
    if (isWorkMachine(row.model)) return { day, v: d.minutes.operating > 30 ? d.energyOutKwh / (d.minutes.operating / 60) : null };
    return { day, v: d.distanceKm > 0.5 ? d.distanceKm / d.energyOutKwh : null };
  });
  const valid = km > 0.5 && kwh > 0.1;
  return {
    row, km, kwh, driveKwh: kwh - idleKwh, idleKwh, regenKwh, opH, movH, coverage, days: ok.length,
    kmPerKwh: valid ? km / kwh : null, kwhPerKm: valid ? kwh / km : null,
    kwhPerOpH: opH > 0.5 ? kwh / opH : null, avgKmh: movH > 0.2 ? km / movH : null, series,
  };
}


export function MileagePage() {
  const { rows, engine, now } = useFleet();
  const nav = useNavigate();
  const [period, setPeriod] = useState<Period>('7');
  const [unit, setUnit] = useState<Unit>('kmkwh');
  const [tariff, setTariff] = useState(9);
  const [sel, setSel] = useState<string | null>(null);
  const [trendModel, setTrendModel] = useState<string | null>(null);

  const days = dayKeys(now, Number(period));
  const all = useMemo(() => rows.map((r) => stats(r, days.map((d) => engine.daily.get(`${r.vehicle.id}|${d}`)).filter((x): x is DailyStats => !!x), days)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, engine.version, rows.map((r) => r.vehicle.id).join()]);

  // classes = vehicle models in scope
  const classes = useMemo(() => {
    const ms = [...new Map(all.map((s) => [s.row.model.id, s.row.model])).values()];
    return ms.map((m) => {
      const vs = all.filter((s) => s.row.model.id === m.id);
      const km = sum(vs.map((s) => s.km)), kwh = sum(vs.map((s) => s.kwh)), opH = sum(vs.map((s) => s.opH));
      const work = isWorkMachine(m);
      const vals = vs.map(score).filter((x): x is number => x !== null);
      const med = vals.length ? median(vals) : null;
      const ranked = vs.filter((s) => score(s) !== null).sort((a, b) => (work ? score(a)! - score(b)! : score(b)! - score(a)!));
      return { model: m, vs, km, kwh, kmPerKwh: kwh > 0.1 ? km / kwh : null, kwhPerKm: km > 0.5 ? kwh / km : null, kwhPerOpH: opH > 0.5 ? kwh / opH : null, med, best: ranked[0], worst: ranked[ranked.length - 1] };
    });
  }, [all]);
  const medOf = (modelId: string) => classes.find((c) => c.model.id === modelId)?.med ?? null;
  /** % better (+) or worse (−) than the class median on the class's own measure. */
  const delta = (s: VStat) => {
    const m = medOf(s.row.model.id), v = score(s);
    if (v === null || !m) return null;
    return isWorkMachine(s.row.model) ? ((m - v) / m) * 100 : ((v - m) / m) * 100;
  };

  const selected = all.find((s) => s.row.vehicle.id === sel) ?? [...all].filter((s) => delta(s) !== null).sort((a, b) => delta(a)! - delta(b)!)[0] ?? all[0];
  const tm = trendModel && classes.some((c) => c.model.id === trendModel) ? trendModel : classes[0]?.model.id;
  const trendVs = all.filter((s) => s.row.model.id === tm);
  const trendWork = trendVs[0] ? isWorkMachine(trendVs[0].row.model) : false;

  const mileage = (kmPerKwh: number | null, kwhPerKm: number | null, d = 3) =>
    unit === 'kmkwh' ? (kmPerKwh === null ? '—' : fmtNum(kmPerKwh, d)) : (kwhPerKm === null ? '—' : fmtNum(kwhPerKm, 2));
  const mileageUnit = unit === 'kmkwh' ? 'km/kWh' : 'kWh/km';
  const periodLabel = period === '1' ? 'Today' : `Last ${period} days`;

  const csv = () => downloadCsv(`EV-Fleet-Mileage-${days[0]}_${days[days.length - 1]}.csv`,
    ['Vehicle', 'Model', 'Type', 'Site', 'Distance km', 'Energy kWh', 'km/kWh', 'kWh/km', 'kWh per operating hour', 'vs class median %', `Est. cost ₹/km @ ₹${tariff}/kWh`, 'Energy basis', 'Energy coverage %'],
    all.map((s) => [s.row.vehicle.id, s.row.model.id, s.row.model.type, s.row.site.short, fmtNum(s.km, 1), fmtNum(s.kwh, 1), s.kmPerKwh === null ? 'N/A' : fmtNum(s.kmPerKwh, 3), s.kwhPerKm === null ? 'N/A' : fmtNum(s.kwhPerKm, 2), s.kwhPerOpH === null ? 'N/A' : fmtNum(s.kwhPerOpH, 1), delta(s) === null ? 'N/A' : fmtNum(delta(s)!, 1), s.kwhPerKm === null ? 'N/A' : fmtNum(s.kwhPerKm * tariff, 2), basisOf(s.row.model), fmtNum(s.coverage, 1)]),
    [`Report: Vehicle mileage`, `Period: ${periodLabel} (${days[0]} – ${days[days.length - 1]})`, `Mileage = Σ distance ÷ Σ energy; vehicle-days with energy coverage below ${MIN_COVERAGE}% excluded`, `Cost is an estimate at an assumed tariff of ₹${tariff}/kWh`]);

  return (
    <div className="ev-stack">
      <div className="ev-toolbar" style={{ marginBottom: 0 }}>
        <Seg value={period} onChange={setPeriod} options={[{ id: '1', label: 'Today' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} />
        <Seg value={unit} onChange={setUnit} options={[{ id: 'kmkwh', label: 'km per kWh' }, { id: 'kwhkm', label: 'kWh per km' }]} />
        <label className="ev-tariff"><IndianRupee size={14} /> Tariff
          <input className="ev-input" type="number" min={1} step={0.5} value={tariff} onChange={(e) => setTariff(Math.max(0, Number(e.target.value)))} /> /kWh <EstimateTag />
        </label>
        <span className="spacer" />
        <button className="ev-btn" onClick={csv}><Download size={14} /> Download mileage CSV</button>
      </div>

      {/* ---- class headline cards */}
      <div className="ev-grid ev-grid-3">
        {classes.map((c) => {
          const Icon = CLASS_ICON[c.model.type] ?? Truck;
          const work = isWorkMachine(c.model);
          return (
            <div key={c.model.id} className="ev-card ev-mil-class">
              <div className="ev-mil-class-head">
                <div className="ev-kpi-icon" style={{ color: 'var(--ev-primary)', background: 'var(--ev-primary-soft)' }}><Icon size={18} /></div>
                <div><div style={{ fontWeight: 600 }}>{c.model.type}s · {c.model.id}</div><div className="muted" style={{ fontSize: 12 }}>{c.vs.length} vehicles · {periodLabel.toLowerCase()} · {fmtNum(c.km, 0)} km</div></div>
                <span style={{ marginLeft: 'auto' }}><SourceTag source="CALC" /></span>
              </div>
              {work ? (
                <>
                  <div className="ev-mil-big">{c.kwhPerOpH === null ? '—' : fmtNum(c.kwhPerOpH, 1)}<small>kWh per operating hour</small></div>
                  <div className="ev-mil-sub">≈ <b>₹{c.kwhPerOpH === null ? '—' : fmtNum(c.kwhPerOpH * tariff, 0)}</b>/operating hour <EstimateTag /><br />Loaders work mostly in place (digging, loading), so energy per <b>hour</b> is the fair measure. Travel mileage: <b>{mileage(c.kmPerKwh, c.kwhPerKm)}</b> {mileageUnit}.</div>
                </>
              ) : (
                <>
                  <div className="ev-mil-big">{mileage(c.kmPerKwh, c.kwhPerKm)}<small>{mileageUnit}</small></div>
                  <div className="ev-mil-sub">
                    {unit === 'kmkwh' ? <>= <b>{c.kwhPerKm === null ? '—' : fmtNum(c.kwhPerKm, 2)}</b> kWh/km</> : <>= <b>{c.kmPerKwh === null ? '—' : fmtNum(c.kmPerKwh, 3)}</b> km/kWh</>}
                    {' · '}≈ <b>₹{c.kwhPerKm === null ? '—' : fmtNum(c.kwhPerKm * tariff, 1)}</b>/km <EstimateTag />
                  </div>
                </>
              )}
              {c.best && c.worst && c.best !== c.worst && (
                <div className="ev-mil-range">
                  
                  {<span><Trophy size={13} color="var(--ev-green)" /> Best <b>{c.best.row.vehicle.id}</b> {fmtNum(score(c.best)!, work ? 1 : 3)}{work ? ' kWh/h' : ''}</span>}
                  {(delta(c.worst) ?? 0) <= -3 && <span><TrendingDown size={13} color="var(--ev-red)" /> Needs attention <b>{c.worst.row.vehicle.id}</b> {fmtNum(score(c.worst)!, work ? 1 : 3)}{work ? ' kWh/h' : ''} ({fmtNum(delta(c.worst)!, 0)}%)</span>}
                  {(delta(c.worst) ?? 0) > -3 && <span className="muted">No vehicle more than 3% below class median</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="ev-grid ev-grid-main">
        {/* ---- league table */}
        <Panel flush title="Mileage by vehicle" sub={`${periodLabel} · ranked within each vehicle class · click a vehicle to see what drives its mileage`}>
          <div className="ev-table-wrap">
            <table className="ev-table ev-mil-table">
              <thead><tr><th>Vehicle</th><th className="r">Distance</th><th className="r">Energy</th><th>Mileage ({mileageUnit})</th><th className="r">vs class</th><th className="r">Est. cost</th><th>Daily trend</th></tr></thead>
              <tbody>
                {classes.map((c) => {
                  const work = isWorkMachine(c.model);
                  const vs = [...c.vs].sort((a, b) => (score(a) === null ? 1 : score(b) === null ? -1 : work ? score(a)! - score(b)! : score(b)! - score(a)!));
                  const maxV = Math.max(...vs.map((s) => score(s) ?? 0), c.med ?? 0) * 1.12 || 1;
                  return [
                    <tr key={`h-${c.model.id}`} className="ev-mil-group"><td colSpan={7}>{c.model.type}s · {c.model.name}{work && <span className="muted"> · compared on kWh per operating hour (lower is better)</span>}</td></tr>,
                    ...vs.map((s, i) => {
                      const d = delta(s);
                      return (
                        <tr key={s.row.vehicle.id} className={clsx('click', selected?.row.vehicle.id === s.row.vehicle.id && 'sel')} onClick={() => setSel(s.row.vehicle.id)}>
                          <td><span className="ev-mil-rank">{score(s) === null ? '–' : i + 1}</span><b>{s.row.vehicle.id}</b> <span className="muted" style={{ fontSize: 12 }}>{s.row.site.short}</span></td>
                          <td className="r num">{fmtNum(s.km, 0)} km</td>
                          <td className="r num">{fmtNum(s.kwh, 0)} kWh</td>
                          <td style={{ minWidth: 190 }}>
                            {score(s) === null ? <span className="muted" style={{ fontSize: 12 }}>Not enough valid data</span> : (
                              <div className="ev-mil-bar">
                                <div className="ev-mil-bar-track">
                                  <div className="ev-mil-bar-fill" style={{ width: `${(score(s)! / maxV) * 100}%`, background: d !== null && d < -10 ? 'var(--ev-red)' : d !== null && d > 5 ? 'var(--ev-green)' : 'var(--ev-primary)' }} />
                                  {c.med && <div className="ev-mil-bar-med" style={{ left: `${(c.med / maxV) * 100}%` }} title={`Class median ${fmtNum(c.med, work ? 1 : 3)} ${work ? 'kWh/h' : 'km/kWh'}`} />}
                                </div>
                                <b className="num">{work ? <>{fmtNum(s.kwhPerOpH!, 1)}<small className="muted"> kWh/h</small></> : mileage(s.kmPerKwh, s.kwhPerKm)}</b>
                              </div>
                            )}
                          </td>
                          <td className="r">{d === null ? '—' : <Badge tone={d < -10 ? 'red' : d < -3 ? 'orange' : d > 3 ? 'green' : 'slate'}>{d > 0 ? '+' : ''}{fmtNum(d, 1)}%</Badge>}</td>
                          <td className="r num">{work ? (s.kwhPerOpH === null ? '—' : `₹${fmtNum(s.kwhPerOpH * tariff, 0)}/h`) : s.kwhPerKm === null ? '—' : `₹${fmtNum(s.kwhPerKm * tariff, 1)}/km`}</td>
                          <td style={{ width: 120 }}><Spark data={s.series} color={d !== null && d < -10 ? CHART.red : CHART.primary} /></td>
                        </tr>
                      );
                    }),
                  ];
                })}
              </tbody>
            </table>
          </div>
          <div className="ev-pager" style={{ justifyContent: 'flex-start', gap: 6 }}>
            <Info size={13} /> Green = better than class median, red = more than 10% worse. The marker on each bar is the class median.
          </div>
        </Panel>

        {/* ---- explain selected vehicle */}
        {selected && <WhyPanel s={selected} cls={classes.find((c) => c.model.id === selected.row.model.id)!} tariff={tariff} onOpen={() => nav(`/app/vehicles/${selected.row.vehicle.id}`)} delta={delta(selected)} all={all} />}
      </div>

      {/* ---- trend chart */}
      <Panel title="Daily mileage trend" sub={`${trendWork ? 'kWh per operating hour (lower is better)' : 'km per kWh'} per day · dashed line = class median for the period · days below ${MIN_COVERAGE}% energy-data coverage are left blank`}
        actions={<Seg value={tm ?? ''} onChange={setTrendModel} options={classes.map((c) => ({ id: c.model.id, label: `${c.model.type}s` }))} />}>
        <div style={{ height: 280 }}>
          <ResponsiveContainer>
            <LineChart data={days.map((day) => Object.fromEntries([['day', formatDayKey(day)], ...trendVs.map((s) => [s.row.vehicle.id, s.series.find((x) => x.day === day)?.v ?? null])]))} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} width={48} tickFormatter={(v) => fmtNum(v, trendWork ? 0 : 2)} />
              <Tooltip content={<ChartTip unit={trendWork ? 'kWh/h' : 'km/kWh'} digits={trendWork ? 1 : 3} />} />
              {medOf(tm ?? '') && <ReferenceLine y={medOf(tm ?? '')!} stroke={CHART.slate} strokeDasharray="5 4" label={{ value: 'class median', position: 'insideTopRight', fontSize: 11, fill: CHART.slate }} />}
              {trendVs.map((s, i) => <Line key={s.row.vehicle.id} dataKey={s.row.vehicle.id} name={s.row.vehicle.id} stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={selected?.row.vehicle.id === s.row.vehicle.id ? 3 : 1.6} dot={period !== '14'} connectNulls={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Callout tone="blue" icon={<Info size={15} />}>
        <b>How mileage is calculated.</b> Mileage = total distance ÷ total battery energy used over the period (never an average of daily ratios).
        Distance comes from the CAN odometer; energy from the BMS discharge counter where the vehicle provides it, otherwise from integrating pack voltage × current.
        Energy includes driving and on-board loads (hydraulics, HVAC); regenerative braking is already netted off. Vehicle-days with under {MIN_COVERAGE}% energy-data coverage are excluded.
        Rupee cost is an estimate at the tariff you enter, not a billing figure.
      </Callout>
    </div>
  );
}

const basisOf = (m: VehicleModel) => (m.signals.includes('cumDischarge') ? 'BMS discharge counter (CAN)' : 'Pack V × I integration (calculated)');

function Spark({ data, color }: { data: { day: string; v: number | null }[]; color: string }) {
  if (data.filter((d) => d.v !== null).length < 2) return <span className="muted" style={{ fontSize: 11 }}>—</span>;
  return (
    <div style={{ height: 28 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Line dataKey="v" stroke={color} strokeWidth={1.6} dot={false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface ClassAgg { model: VehicleModel; med: number | null; vs: VStat[] }

function WhyPanel({ s, cls, tariff, onOpen, delta, all }: { s: VStat; cls: ClassAgg; tariff: number; onOpen: () => void; delta: number | null; all: VStat[] }) {
  const peers = all.filter((x) => x.row.model.id === s.row.model.id && x.row.vehicle.id !== s.row.vehicle.id && x.km > 0.5);
  const peerDrivePerKm = median(peers.map((p) => p.driveKwh / p.km).filter((x) => Number.isFinite(x)));
  const peerIdleShare = median(peers.map((p) => (p.kwh ? p.idleKwh / p.kwh : 0)));
  const peerSpeed = median(peers.map((p) => p.avgKmh ?? 0).filter((x) => x > 0));
  const drivePerKm = s.km > 0.5 ? s.driveKwh / s.km : null;
  const idleShare = s.kwh ? s.idleKwh / s.kwh : 0;
  const regenShare = s.kwh ? s.regenKwh / (s.kwh + s.regenKwh) : 0;
  const total = Math.max(1e-6, s.driveKwh + s.idleKwh);

  const findings: { tone: 'red' | 'orange' | 'green' | 'blue'; text: string }[] = [];
  if (drivePerKm !== null && peers.length && peerDrivePerKm > 0) {
    const dd = ((drivePerKm - peerDrivePerKm) / peerDrivePerKm) * 100;
    if (dd > 10) findings.push({ tone: 'red', text: `Uses ${fmtNum(dd, 0)}% more energy per km while driving than similar vehicles on the same site. At similar speeds this usually points to higher rolling resistance: check tyre pressure, brake drag and wheel alignment.` });
    else if (dd < -5) findings.push({ tone: 'green', text: `Driving energy per km is ${fmtNum(-dd, 0)}% better than similar vehicles.` });
  }
  if (peers.length && idleShare - peerIdleShare > 0.05) findings.push({ tone: 'orange', text: `${fmtNum(idleShare * 100, 0)}% of energy is used while stationary (class: ${fmtNum(peerIdleShare * 100, 0)}%). Reduce idle time with the vehicle in READY, or review long waits at loading points.` });
  if (s.avgKmh && peerSpeed && s.avgKmh < peerSpeed * 0.9) findings.push({ tone: 'orange', text: `Average moving speed ${fmtNum(s.avgKmh, 1)} km/h vs ${fmtNum(peerSpeed, 1)} km/h for the class. Check for power derating or congestion.` });
  if (!findings.length) findings.push({ tone: 'green', text: 'Mileage is in line with similar vehicles. No action needed.' });

  return (
    <Panel title={<>{s.row.vehicle.id} · what drives its mileage</>} sub={`${s.row.model.name} · ${s.row.site.name}`} actions={<button className="ev-btn" onClick={onOpen}>Vehicle detail</button>}>
      <div className="ev-mil-why-head">
        <div><div className="muted" style={{ fontSize: 12 }}>Mileage</div><div className="ev-mil-big" style={{ fontSize: 30 }}>{isWorkMachine(s.row.model) ? <>{s.kwhPerOpH === null ? '—' : fmtNum(s.kwhPerOpH, 1)}<small>kWh/h</small></> : <>{s.kmPerKwh === null ? '—' : fmtNum(s.kmPerKwh, 3)}<small>km/kWh</small></>}</div></div>
        <div><div className="muted" style={{ fontSize: 12 }}>Energy per km</div><div className="ev-mil-mid">{s.kwhPerKm === null ? '—' : fmtNum(s.kwhPerKm, 2)} <small>kWh</small></div></div>
        <div><div className="muted" style={{ fontSize: 12 }}>Est. cost</div><div className="ev-mil-mid">₹{s.kwhPerKm === null ? '—' : fmtNum(s.kwhPerKm * tariff, 1)} <small>/km</small></div></div>
      </div>
      {delta !== null && cls.med && <div style={{ margin: '4px 0 14px' }}>{delta >= 0 ? <TrendingUp size={14} color="var(--ev-green)" /> : <TrendingDown size={14} color="var(--ev-red)" />} <b>{delta > 0 ? '+' : ''}{fmtNum(delta, 1)}%</b> <span className="muted">vs class median {fmtNum(cls.med, isWorkMachine(s.row.model) ? 1 : 3)} {isWorkMachine(s.row.model) ? 'kWh/h' : 'km/kWh'}</span></div>}

      <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Where the energy went</div>
      <div className="ev-mil-split">
        <div style={{ width: `${(s.driveKwh / total) * 100}%`, background: 'var(--ev-primary)' }} title="Driving" />
        <div style={{ width: `${(s.idleKwh / total) * 100}%`, background: 'var(--ev-orange)' }} title="Stationary" />
      </div>
      <div className="ev-mil-split-legend">
        <span><i style={{ background: 'var(--ev-primary)' }} />Driving {fmtNum(s.driveKwh, 0)} kWh ({fmtNum((s.driveKwh / total) * 100, 0)}%)</span>
        <span><i style={{ background: 'var(--ev-orange)' }} />Stationary / work {fmtNum(s.idleKwh, 0)} kWh ({fmtNum(idleShare * 100, 0)}%)</span>
      </div>

      <dl className="ev-kv" style={{ gridTemplateColumns: '1fr auto', margin: '14px 0' }}>
        <dt>Distance <SourceTag source="CAN" /></dt><dd className="num">{fmtNum(s.km, 1)} km</dd>
        <dt>Driving energy per km</dt><dd className="num">{drivePerKm === null ? '—' : `${fmtNum(drivePerKm, 2)} kWh`} {peers.length > 0 && <span className="muted">(class {fmtNum(peerDrivePerKm, 2)})</span>}</dd>
        <dt>Regen recovered</dt><dd className="num">{s.row.model.signals.includes('cumRegen') || s.row.model.type === 'Shuttle' ? `${fmtNum(s.regenKwh, 0)} kWh (${fmtNum(regenShare * 100, 1)}%)` : <span className="muted">Not available from vehicle</span>}</dd>
        <dt>Average moving speed</dt><dd className="num">{s.avgKmh === null ? '—' : `${fmtNum(s.avgKmh, 1)} km/h`}</dd>
        {isWorkMachine(s.row.model) && <><dt>Energy per operating hour</dt><dd className="num">{s.kwhPerOpH === null ? '—' : `${fmtNum(s.kwhPerOpH, 1)} kWh/h`}</dd></>}
        <dt>Energy basis</dt><dd style={{ fontSize: 12 }}>{basisOf(s.row.model)} · coverage {fmtNum(s.coverage, 0)}%</dd>
      </dl>

      <div className="ev-stack" style={{ gap: 8 }}>
        {findings.map((f) => <Callout key={f.text} tone={f.tone} icon={<Lightbulb size={15} />}>{f.text}</Callout>)}
      </div>
    </Panel>
  );
}

