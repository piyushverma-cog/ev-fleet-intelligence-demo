import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BatteryCharging, Clock, PlugZap, Zap, AlertOctagon, CalendarClock, Info } from 'lucide-react';
import { useFleet } from '@/store/useFleet';
import { KpiCard } from '@/components/common/KpiCard';
import { Callout, Panel, Seg, Tabs } from '@/components/common/Panel';
import { Badge, SourceTag, EstimateTag } from '@/components/common/Badges';
import { SessionTable } from '@/components/common/tables';
import { SocBar, SocGauge } from '@/components/common/SocBar';
import { MetricTile } from '@/components/common/MetricTile';
import { HourAxis, StateStrip, StripLegend } from '@/components/common/StateStrip';
import { timeToTarget, canMetric } from '@/domain/calc';
import { planFor, type PlanVerdict } from '@/domain/planner';
import { chargeTarget } from '@/sim/physics';
import { DAY, HOUR, formatDuration, formatTime } from '@/utils/time';
import { fmtNum, sum } from '@/utils/format';
import { DTCS, dtcDescription } from '@/sim/dtc';

type Tab = 'live' | 'sessions' | 'timeline' | 'planner';
const VERDICT: Record<PlanVerdict, { label: string; tone: 'red' | 'orange' | 'green' | 'blue' | 'slate' }> = {
  CHARGE_NOW: { label: 'Charge now', tone: 'red' },
  CHARGE_AT_BREAK: { label: 'Charge before shift end', tone: 'orange' },
  OK: { label: 'Completes shift', tone: 'green' },
  CHARGING: { label: 'Charging', tone: 'blue' },
  UNAVAILABLE: { label: 'Cannot project', tone: 'slate' },
};

export function ChargingPage() {
  const { rows, engine, now, th } = useFleet();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('live');
  const [period, setPeriod] = useState<'1' | '7' | '14'>('7');
  const [vf, setVf] = useState('all');
  const [sf, setSf] = useState('all');
  const ids = new Set(rows.map((r) => r.vehicle.id));
  const from = now - Number(period) * DAY;
  const sessions = useMemo(() => engine.allSessions().filter((s) => ids.has(s.vehicleId) && s.start >= from).sort((a, b) => b.start - a.start),
    [engine.version, period, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = sessions.filter((s) => (vf === 'all' || s.vehicleId === vf) && (sf === 'all' || s.status === sf));
  const charging = rows.filter((r) => r.freshness !== 'OFFLINE' && (r.tel?.chargeState === 'CHARGING' || r.tel?.chargeState === 'COMPLETE' || r.tel?.chargeState === 'FAULT'));
  const closed = sessions.filter((s) => s.end);
  const totalDur = sum(sessions.map((s) => (s.end ?? now) - s.start));
  const interrupted = sessions.filter((s) => s.status === 'INTERRUPTED');
  const plan = planFor(rows, now, th.lowSoc);

  return (
    <div>
      <div className="ev-kpi-row" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
        <KpiCard icon={PlugZap} tone="blue" label="Charging now" value={charging.length} sub={`${charging.filter((r) => r.tel?.chargeState === 'CHARGING').length} drawing power`} />
        <KpiCard icon={BatteryCharging} tone="primary" label="Charging sessions" value={sessions.length} sub={`Last ${period === '1' ? '24 h' : `${period} days`} · valid start/end`} />
        <KpiCard icon={Clock} tone="teal" label="Total charging duration" value={formatDuration(totalDur)} sub={`Avg ${formatDuration(totalDur / Math.max(1, sessions.length))} per session`} tag={<SourceTag source="CALC" />} />
        <KpiCard icon={Zap} tone="purple" label="Energy added" value={fmtNum(sum(sessions.map((s) => s.energyAddedKwh ?? 0)), 0)} unit="kWh" sub="Vehicle-side (BMS counter / V×I)" tag={<SourceTag source="CALC" />} />
        <KpiCard icon={AlertOctagon} tone={interrupted.length ? 'red' : 'slate'} label="Interrupted sessions" value={interrupted.length} sub={`${closed.length ? fmtNum((interrupted.length / closed.length) * 100, 1) : 0}% of completed sessions`} onClick={() => { setTab('sessions'); setSf('INTERRUPTED'); }} />
        <KpiCard icon={CalendarClock} tone="orange" label="Need charge this shift" value={plan.filter((p) => p.verdict === 'CHARGE_NOW' || p.verdict === 'CHARGE_AT_BREAK').length} sub="Shift Charging Planner" onClick={() => setTab('planner')} tag={<EstimateTag />} />
      </div>

      <div className="ev-toolbar" style={{ marginBottom: 0 }}>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'live', label: 'Live charging', count: charging.length }, { id: 'sessions', label: 'Session history', count: sessions.length }, { id: 'timeline', label: '24 h timeline' }, { id: 'planner', label: 'Shift charging planner' }]} />
        <span className="spacer" />
        {tab === 'sessions' && <Seg value={period} onChange={setPeriod} options={[{ id: '1', label: '24 h' }, { id: '7', label: '7 days' }, { id: '14', label: '14 days' }]} />}
      </div>

      {tab === 'live' && (
        charging.length === 0 ? <Panel><div className="ev-empty">No vehicles are charging right now.</div></Panel> : (
          <div className="ev-grid ev-grid-3">
            {charging.map((r) => {
              const tel = r.tel!;
              const ttt = timeToTarget(r.rt, chargeTarget(r.model));
              const open = engine.allSessions().find((s) => s.vehicleId === r.vehicle.id && s.status === 'IN_PROGRESS');
              const fault = tel.chargeState === 'FAULT' ? tel.activeDtcs.map((k) => DTCS[k]).find((d) => d && (d.ecu === 'Charger' || d.ecu === 'OBC')) : null;
              return (
                <Panel key={r.vehicle.id} title={<span className="click" style={{ cursor: 'pointer' }} onClick={() => nav(`/app/vehicles/${r.vehicle.id}`)}>{r.vehicle.id} · {r.vehicle.name}</span>} sub={`${r.model.chargeInterface} · ${r.site.short}`}
                  actions={tel.chargeState === 'CHARGING' ? <Badge tone="blue" dot>Charging</Badge> : tel.chargeState === 'COMPLETE' ? <Badge tone="green">Complete</Badge> : <Badge tone="red">Charger fault</Badge>}>
                  <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                    <SocGauge soc={tel.soc} size={120} low={th.lowSoc} />
                    <div className="ev-metric-grid" style={{ gridTemplateColumns: '1fr 1fr', flex: 1 }}>
                      <MetricTile m={tel.chargeKw !== null ? { label: 'Charging power', value: tel.chargeKw, unit: 'kW', source: 'CALC', formula: 'Charge voltage × charge current ÷ 1000', inputs: [{ label: 'Charge voltage', value: `${fmtNum(tel.chargeV)} V`, source: 'CAN' }, { label: 'Charge current', value: `${fmtNum(tel.chargeI)} A`, source: 'CAN' }] } : canMetric('Charging power', null, 'kW')} />
                      <MetricTile m={canMetric('Charge current', tel.chargeI, 'A')} />
                      <MetricTile m={canMetric('Charge voltage', tel.chargeV, 'V')} />
                      <MetricTile m={ttt} />
                    </div>
                  </div>
                  {open && <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Session since {formatTime(open.start)} · SOC {fmtNum(open.socStart, 0)}% → {fmtNum(tel.soc, 0)}% · {fmtNum(open.energyAddedKwh, 1)} kWh added</div>}
                  {fault && <div style={{ marginTop: 10 }}><Callout tone="red" icon={<AlertOctagon size={15} />}>{dtcDescription(fault)}</Callout></div>}
                </Panel>
              );
            })}
          </div>
        )
      )}

      {tab === 'sessions' && (
        <Panel flush title="Charging sessions" sub="Start/end from charging-state signal transitions · energy from BMS charge counter (CAN) or V×I integration (CALC)"
          actions={<>
            <select className="ev-select" value={vf} onChange={(e) => setVf(e.target.value)}><option value="all">All vehicles</option>{rows.map((r) => <option key={r.vehicle.id} value={r.vehicle.id}>{r.vehicle.id}</option>)}</select>
            <select className="ev-select" value={sf} onChange={(e) => setSf(e.target.value)}><option value="all">All statuses</option><option value="COMPLETE">Complete</option><option value="INTERRUPTED">Interrupted</option><option value="IN_PROGRESS">In progress</option></select>
          </>}>
          <SessionTable sessions={shown} now={now} />
        </Panel>
      )}

      {tab === 'timeline' && (
        <Panel title="Last 24 hours" sub="Charging, operation and data gaps per vehicle (from decoded VCU and charging-state signals)" actions={<StripLegend />}>
          <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '8px 12px', alignItems: 'center' }}>
            <span /><HourAxis from={now - DAY} to={now} />
            {rows.map((r) => (
              <Fragment key={r.vehicle.id}>
                <span style={{ fontSize: 12.5 }}><b>{r.vehicle.id}</b> <span className="faint">{r.model.type}</span></span>
                <StateStrip samples={r.rt.detail} from={now - DAY} to={now} moveKmh={th.movingSpeedKmh} />
              </Fragment>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'planner' && (
        <div className="ev-stack">
          <Callout tone="purple" icon={<Info size={15} />}>
            <b>Advisory only.</b> The planner projects when each vehicle will reach the {th.lowSoc}% low-SOC threshold from its recent SOC drop rate, and compares that with the time left in its shift. It suggests a charging order. It never starts, stops or schedules a charger.
          </Callout>
          <Panel flush title="Shift charging planner" sub="Most urgent first · SOC drop rate measured over the last 2 h of operation (charging excluded)">
            <div className="ev-table-wrap">
              <table className="ev-table">
                <thead><tr><th className="c">Queue</th><th>Vehicle</th><th>SOC</th><th className="r">SOC drop rate</th><th className="r">Time to {th.lowSoc}%</th><th>Shift ends</th><th className="r">Margin</th><th>Recommendation</th><th>Basis</th></tr></thead>
                <tbody>
                  {plan.map((p) => (
                    <tr key={p.row.vehicle.id} className="click" onClick={() => nav(`/app/vehicles/${p.row.vehicle.id}`)}>
                      <td className="c">{p.slot ? <span className="ev-badge tone-primary">#{p.slot}</span> : <span className="faint">—</span>}</td>
                      <td><b>{p.row.vehicle.id}</b><span className="sub">{p.row.vehicle.name} · {p.row.site.short}</span></td>
                      <td><SocBar soc={p.row.tel?.soc ?? null} low={th.lowSoc} /></td>
                      <td className="r num">{p.socRatePerHr !== null ? `${fmtNum(p.socRatePerHr, 1)} %/h` : '—'}</td>
                      <td className="r num">{p.hoursToLow !== null ? formatDuration(p.hoursToLow * HOUR) : '—'}</td>
                      <td className="nowrap">{formatTime(p.shiftEnd)} <span className="faint">({fmtNum(p.hoursLeft, 1)} h)</span></td>
                      <td className="r num" style={{ color: p.marginHrs !== null && p.marginHrs < 0 ? 'var(--ev-red)' : undefined }}>{p.marginHrs !== null ? `${p.marginHrs >= 0 ? '+' : '−'}${formatDuration(Math.abs(p.marginHrs) * HOUR)}` : '—'}</td>
                      <td><Badge tone={VERDICT[p.verdict].tone}>{VERDICT[p.verdict].label}</Badge></td>
                      <td className="muted" style={{ fontSize: 12 }}>{p.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ev-pager" style={{ justifyContent: 'flex-start', gap: 10 }}><EstimateTag /> Projection assumes the recent duty cycle continues. Payload, route and weather changes will move it.</div>
          </Panel>
        </div>
      )}
    </div>
  );
}
