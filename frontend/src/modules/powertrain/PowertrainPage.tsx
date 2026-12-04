import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { Gauge, Thermometer, Info } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { Callout, Panel } from '@/components/common/Panel';
import { Badge, SourceTag, StatusBadge } from '@/components/common/Badges';
import { TimeSeries, withGaps } from '@/components/common/TimeSeries';
import { MetricInline } from '@/components/common/MetricTile';
import { ChartTip } from '@/components/common/ChartTip';
import { CHART } from '@/components/common/status';
import { visibleRing, naMetric, type Metric } from '@/domain/calc';
import { DTCS } from '@/sim/dtc';
import { fmtNum } from '@/utils/format';
import { HOUR } from '@/utils/time';
import type { Telemetry } from '@/domain/types';

function motorPower(t: Telemetry | null): Metric {
  if (!t || t.motorTorque === null || t.motorRpm === null) return naMetric('Motor power', 'Needs motor torque and speed signals', 'kW');
  const p = (t.motorTorque * t.motorRpm) / 9549;
  return { label: 'Motor power', value: p, unit: 'kW', digits: 0, source: 'CALC', formula: 'P [kW] = Torque [Nm] × Speed [rpm] ÷ 9549', inputs: [{ label: 'Motor torque', value: `${fmtNum(t.motorTorque, 0)} Nm`, source: 'CAN' }, { label: 'Motor speed', value: `${fmtNum(t.motorRpm, 0)} rpm`, source: 'CAN' }] };
}

export function PowertrainPage() {
  const { rows, now, th } = useFleet();
  const [sel, setSel] = useState(rows.find((r) => r.vehicle.scenario === 'inverterFault')?.vehicle.id ?? rows[0].vehicle.id);
  const row = rows.find((r) => r.vehicle.id === sel) ?? rows[0];
  const ring = visibleRing(row.rt);
  const detail24 = withGaps(row.rt.detail.filter((x) => x.t >= now - 24 * HOUR), 3 * 60_000, (t) => ({ t } as unknown as Telemetry));
  const opPoints = row.rt.detail.filter((x) => x.t >= now - 24 * HOUR && (x.motorRpm ?? 0) > 50 && x.motorTorque !== null).map((x) => ({ rpm: x.motorRpm, torque: x.motorTorque }));
  const modeProfile = rows.filter((r) => r.model.signals.includes('driveMode')).map((r) => {
    const s = r.rt.detail.filter((x) => x.t >= now - 24 * HOUR && x.driveMode);
    const c = { ECO: 0, NORMAL: 0, POWER: 0 } as Record<string, number>;
    s.forEach((x) => c[x.driveMode!]++);
    const n = Math.max(1, s.length);
    return { v: r.vehicle.id, ECO: (c.ECO / n) * 100, NORMAL: (c.NORMAL / n) * 100, POWER: (c.POWER / n) * 100 };
  });

  return (
    <div className="ev-stack">
      <Panel flush title="Powertrain status" sub="VCU and motor controller signals · click a vehicle for detail · only mapped signals are shown" icon={<Gauge size={15} />}>
        <div className="ev-table-wrap">
          <table className="ev-table">
            <thead><tr><th>Vehicle</th><th>Status</th><th>VCU state</th><th>Drive mode</th><th className="r">Speed</th><th className="r">Motor speed</th><th className="r">Torque</th><th className="r">Motor power</th><th className="r">Motor temp</th><th className="r">Inverter temp</th><th>Powertrain DTCs</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const t = r.tel;
                const ptDtcs = (t?.activeDtcs ?? []).map((k) => DTCS[k]).filter((d) => d && (d.ecu === 'MCU' || d.ecu === 'VCU'));
                const hot = (t?.inverterTemp ?? 0) > th.inverterTempHigh;
                return (
                  <tr key={r.vehicle.id} className={`click ${sel === r.vehicle.id ? 'sel' : ''}`} onClick={() => setSel(r.vehicle.id)}>
                    <td><b>{r.vehicle.id}</b><span className="sub">{r.model.id}</span></td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="mono">{t?.vcuState ?? '—'}</td>
                    <td>{t?.driveMode ? <Badge tone={t.driveMode === 'POWER' ? 'orange' : t.driveMode === 'ECO' ? 'green' : 'slate'}>{t.driveMode}</Badge> : <span className="faint">—</span>}</td>
                    <td className="r num">{fmtNum(t?.speed, 1)} km/h</td>
                    <td className="r num">{fmtNum(t?.motorRpm, 0)} rpm</td>
                    <td className="r num">{t?.motorTorque != null ? `${fmtNum(t.motorTorque, 0)} Nm` : <span className="faint" style={{ fontSize: 12 }}>N/A <SourceTag source="NA" /></span>}</td>
                    <td className="r"><MetricInline m={motorPower(t)} /></td>
                    <td className="r num">{fmtNum(t?.motorTemp, 0)} °C</td>
                    <td className="r num" style={{ color: hot ? 'var(--ev-red)' : undefined, fontWeight: hot ? 600 : undefined }}>{fmtNum(t?.inverterTemp, 0)} °C{hot && ' ▲'}</td>
                    <td>{ptDtcs.length ? ptDtcs.map((d) => <Badge key={d.key} tone="orange">{d.ecu} {d.spn}/{d.fmi}</Badge>) : <span className="faint">None</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="ev-grid ev-grid-2">
        <Panel title={`${row.vehicle.id} · live motor data`} sub="Last 5 minutes at 1 Hz">
          {ring.length > 3 ? <TimeSeries seconds height={230} data={ring as unknown as Record<string, number | null>[]} digits={0} series={[{ key: 'motorRpm', name: 'Motor speed', color: CHART.blue, unit: 'rpm' }, ...(row.model.signals.includes('motorTorque') ? [{ key: 'motorTorque', name: 'Torque', color: CHART.orange, unit: 'Nm', axis: 'right' as const }] : [])]} /> : <div className="ev-empty">No live samples</div>}
        </Panel>
        <Panel title={`${row.vehicle.id} · temperatures`} sub="Last 24 h · dashed lines are demo thresholds (OEM limits required)" icon={<Thermometer size={15} />}>
          <TimeSeries height={230} digits={0} data={detail24 as unknown as Record<string, number | null>[]} series={[{ key: 'motorTemp', name: 'Motor', color: CHART.orange, unit: '°C' }, { key: 'inverterTemp', name: 'Inverter', color: CHART.red, unit: '°C' }, { key: 'battTmax', name: 'Battery max', color: CHART.purple, unit: '°C', dashed: true }]} refLines={[{ y: th.inverterTempHigh, label: `Inverter ${th.inverterTempHigh} °C` }]} />
        </Panel>
        <Panel title={`${row.vehicle.id} · torque–speed operating points`} sub="Each dot is a 1-minute sample over the last 24 h. Shows where the motor works hardest.">
          {opPoints.length ? (
            <div style={{ height: 250 }}>
              <ResponsiveContainer>
                <ScatterChart margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
                  <CartesianGrid stroke={CHART.grid} />
                  <XAxis type="number" dataKey="rpm" name="Motor speed" unit=" rpm" tickLine={false} axisLine={false} />
                  <YAxis type="number" dataKey="torque" name="Torque" unit=" Nm" tickLine={false} axisLine={false} />
                  <ZAxis range={[18, 18]} />
                  <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                  <Scatter data={opPoints} fill={CHART.primary} fillOpacity={0.35} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="ev-empty"><Info size={20} />Motor torque is not exposed on {row.model.id}. The operating map needs torque and speed signals.</div>}
        </Panel>
        <Panel title="Drive-mode profile" sub="Share of key-on time per VCU drive mode, last 24 h">
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={modeProfile} margin={{ top: 6, right: 6, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="v" tickLine={false} axisLine={false} />
                <YAxis unit="%" tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip content={<ChartTip unit="%" digits={0} />} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="ECO" stackId="a" fill={CHART.green} name="Eco" />
                <Bar dataKey="NORMAL" stackId="a" fill={CHART.slate} name="Normal" />
                <Bar dataKey="POWER" stackId="a" fill={CHART.orange} name="Power" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <Callout tone="slate" icon={<Info size={15} />}>Payload, hydraulic work, attachment status and operator behaviour are not shown. They need dedicated sensors or ECU signals that are not in the current signal map (brief §11).</Callout>
    </div>
  );
}
